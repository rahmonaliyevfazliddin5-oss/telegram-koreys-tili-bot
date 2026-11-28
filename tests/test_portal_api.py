import pytest
import os
import sys
from datetime import datetime, timezone
from unittest.mock import AsyncMock, patch, MagicMock
from httpx import AsyncClient, ASGITransport

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.main import app
from app.database import get_db
from app.redis import get_redis
from app.models.student import Student
from app.models.exam import Exam


@pytest.mark.asyncio
async def test_portal_endpoints_access_and_privacy():
    mock_db = AsyncMock()
    mock_redis = AsyncMock()
    app.dependency_overrides[get_db] = lambda: mock_db
    app.dependency_overrides[get_redis] = lambda: mock_redis

    sample_rating = [
        {"rank": 1, "id": 1, "first_name": "Biloliddin", "last_name": "Odiljonov", "grade": "9-sinf", "total_score": 100, "daily_score": 50, "exam_score": 50},
        {"rank": 2, "id": 2, "first_name": "Faxriddin", "last_name": "Maxmudov", "grade": "8-sinf", "total_score": 90, "daily_score": 40, "exam_score": 50},
        {"rank": 3, "id": 3, "first_name": "Dovutbek", "last_name": "Ibrohimov", "grade": "10-sinf", "total_score": 85, "daily_score": 45, "exam_score": 40},
    ]

    fake_student = Student(
        id=1,
        first_name="Biloliddin",
        last_name="Odiljonov",
        grade="9-sinf",
        parent_phone="507540681",
        created_at=datetime.now(timezone.utc)
    )

    try:
        with patch("app.api.routers.portal.calculate_and_cache_rating", new_callable=AsyncMock) as mock_calc, \
             patch("app.api.routers.portal.finalize_pending_lessons", new_callable=AsyncMock), \
             patch("app.api.routers.portal.get_all_students_derived_attendance_stats", new_callable=AsyncMock) as mock_stats, \
             patch("app.api.routers.portal.get_student_derived_attendance_stats", new_callable=AsyncMock) as mock_std_stats:

            mock_calc.return_value = sample_rating
            mock_stats.return_value = {1: {"absences": 1, "lates": 0}, 2: {"absences": 0, "lates": 1}}
            mock_std_stats.return_value = {"absences": 1, "lates": 0}

            fake_exam = Exam(
                id=1,
                date=datetime.now(timezone.utc).date(),
                lesson_no=1,
                name="Oraliq test",
                topic="1-bob",
                created_at=datetime.now(timezone.utc)
            )

            # Setup mock_db execute returns
            async def mock_exec(stmt):
                res = MagicMock()
                s = str(stmt).lower()
                res.scalars.return_value.all.return_value = []
                res.all.return_value = []
                res.scalar_one.return_value = 10
                if "exams" in s:
                    res.scalar_one_or_none.return_value = fake_exam
                elif "students" in s:
                    res.scalar_one_or_none.return_value = fake_student
                else:
                    res.scalar_one_or_none.return_value = None
                return res

            mock_db.execute.side_effect = mock_exec

            async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
                # 1. /api/portal/me -> returns is_admin: False for unauth user
                res_me = await client.get("/api/portal/me")
                assert res_me.status_code == 200
                assert res_me.json() == {"is_admin": False}

                # 2. Leaderboard (No auth required)
                res = await client.get("/api/portal/leaderboard")
                assert res.status_code == 200
                data = res.json()
                assert "students" in data
                assert len(data["students"]) == 3
                # Verify no parent phone in leaderboard
                for s in data["students"]:
                    assert "parent_phone" not in s
                    assert "phone" not in s

                # 3. Attendance (No auth required)
                res_att = await client.get("/api/portal/attendance")
                assert res_att.status_code == 200
                att_data = res_att.json()
                assert "lesson_1" in att_data
                assert "lesson_2" in att_data

                # 4. Students list (No auth required)
                res_std = await client.get("/api/portal/students")
                assert res_std.status_code == 200
                std_data = res_std.json()
                assert "items" in std_data

                # 5. Student detail (No auth required, NO parent phone, shows total_teacher_lessons & attended)
                res_detail = await client.get("/api/portal/students/1")
                assert res_detail.status_code == 200
                d = res_detail.json()
                assert "parent_phone" not in d
                assert "phone" not in d
                assert "total_teacher_lessons" in d
                assert "attended_lessons_count" in d
                assert d["total_teacher_lessons"] == 10
                assert d["attended_lessons_count"] == 9  # 10 lessons - 1 absence = 9 attended

                # 6. Teacher info (No auth required)
                res_tch = await client.get("/api/portal/teacher")
                assert res_tch.status_code == 200
                tch_data = res_tch.json()
                assert "Sohibqiron 245" in tch_data["location"]
                assert "TOPIK" in tch_data["directions"]

                # 7. Latest exam (No auth required, podium & students)
                res_ex = await client.get("/api/portal/latest-exam")
                assert res_ex.status_code == 200
                ex_data = res_ex.json()
                assert "podium" in ex_data
                assert "students" in ex_data
    finally:
        app.dependency_overrides.clear()
