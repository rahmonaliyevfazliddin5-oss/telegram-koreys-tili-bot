"""add two new students and seed latest exam scores

Revision ID: 012_exam_scores_and_two_students
Revises: 011_add_eight_students
Create Date: 2026-11-28 21:50:00.000000

"""
from typing import Sequence, Union
from datetime import datetime, timezone, date
from alembic import op
import sqlalchemy as sa


revision: str = '012_exam_scores_and_two_students'
down_revision: Union[str, None] = '011_add_eight_students'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    conn = op.get_bind()
    inspector = sa.inspect(conn)
    tables = set(inspector.get_table_names())

    if "students" in tables:
        now = datetime.now(timezone.utc)
        # 1. Add Jurayev H and Seytnazarov A
        new_students = [
            ("H", "Jurayev", "9"),
            ("A", "Seytnazarov", "10"),
        ]
        for fn, ln, gr in new_students:
            exists = conn.execute(
                sa.text("SELECT 1 FROM students WHERE first_name = :fn AND last_name = :ln"),
                {"fn": fn, "ln": ln}
            ).first()
            if not exists:
                conn.execute(
                    sa.text(
                        "INSERT INTO students (first_name, last_name, grade, parent_phone, lesson_slots, created_at) "
                        "VALUES (:fn, :ln, :gr, NULL, NULL, :ca)"
                    ),
                    {"fn": fn, "ln": ln, "gr": gr, "ca": now}
                )

    if "exams" in tables and "exam_grades" in tables and "students" in tables:
        now = datetime.now(timezone.utc)
        exam_date = date(2026, 11, 28)

        conn.execute(sa.text("ALTER TABLE exam_grades DROP CONSTRAINT IF EXISTS ck_exam_grades_value"))
        conn.execute(sa.text("ALTER TABLE exam_grades ADD CONSTRAINT ck_exam_grades_value CHECK (value >= 0 AND value <= 100)"))

        # 2. Check or create Exam
        check_exam = conn.execute(
            sa.text("SELECT id FROM exams WHERE name = 'To''g''ri javoblar testi' OR name = 'Test imtihoni' ORDER BY id DESC LIMIT 1")
        ).fetchone()

        if check_exam:
            exam_id = check_exam[0]
        else:
            res = conn.execute(
                sa.text(
                    "INSERT INTO exams (date, lesson_no, name, topic, created_at) "
                    "VALUES (:d, 1, 'To''g''ri javoblar testi', 'Imtihon test savollari natijalari', :ca) "
                    "RETURNING id"
                ),
                {"d": exam_date, "ca": now}
            )
            exam_id = res.scalar()

        # 3. Seed 33 exam scores
        exam_scores = [
            ("Isaqov", "Asadbek", 8),
            ("Karimov", "Bexruzbek", 10),
            ("Gʻofurov", "Elbek", 13),
            ("Xakimov", "Bexruzbek", 11),
            ("Rixsinboev", "Sardor", 15),
            ("Ortiqaliyev", "Raxmatillo", 13),
            ("Rustamov", "Bunyodbek", 6),
            ("Yo‘ldashev", "Muxammadrizo", 23),
            ("Jurayev", "H", 3),
            ("Shavkatov", "Raxmatillo", 7),
            ("Alimov", "Axrorbek", 0),
            ("Ko‘charov", "Yashinbek", 14),
            ("Abdumalikov", "Ilmiddin", 12),
            ("Xudoynazarov", "Baxtiyorjon", 23),
            ("Ibrohimov", "Dovutbek", 25),
            ("Maxmudov", "Azamatjon", 22),
            ("Axmedov", "Javoxir", 12),
            ("Inomova", "Umidaxon", 25),
            ("Egamberdiyev", "Inomjon", 5),
            ("Maxmudov", "Faxriddin", 21),
            ("Tilaganboyev", "Og‘abek", 21),
            ("Abdunabiyev", "Boburjon", 23),
            ("Toshpoʻlatov", "Abdushukur", 24),
            ("Nematjonov", "Xasanxon", 21),
            ("Soyibjanova", "Ruqiyaxon", 25),
            ("Shohobiddinova", "Farangiz", 22),
            ("Tojiboev", "Islombek", 15),
            ("Mo‘ydinova", "Farzona", 25),
            ("Ergashev", "Nuriddin", 21),
            ("Umaraliyev", "Umar Ali", 25),
            ("Odiljonov", "Biloliddin", 13),
            ("Toshtemirov", "Nurillo", 10),
            ("Seytnazarov", "A", 19),
        ]

        for ln, fn, score in exam_scores:
            st = conn.execute(
                sa.text("SELECT id FROM students WHERE last_name = :ln AND first_name = :fn LIMIT 1"),
                {"ln": ln, "fn": fn}
            ).fetchone()
            if not st:
                # Fallback search by first name or last name
                st = conn.execute(
                    sa.text("SELECT id FROM students WHERE last_name = :ln OR first_name = :fn LIMIT 1"),
                    {"ln": ln, "fn": fn}
                ).fetchone()

            if st:
                sid = st[0]
                existing_grade = conn.execute(
                    sa.text("SELECT id FROM exam_grades WHERE exam_id = :eid AND student_id = :sid"),
                    {"eid": exam_id, "sid": sid}
                ).fetchone()

                if existing_grade:
                    conn.execute(
                        sa.text("UPDATE exam_grades SET value = :val WHERE id = :gid"),
                        {"val": score, "gid": existing_grade[0]}
                    )
                else:
                    conn.execute(
                        sa.text(
                            "INSERT INTO exam_grades (exam_id, student_id, value, modifier, created_at) "
                            "VALUES (:eid, :sid, :val, NULL, :ca)"
                        ),
                        {"eid": exam_id, "sid": sid, "val": score, "ca": now}
                    )


def downgrade() -> None:
    pass
