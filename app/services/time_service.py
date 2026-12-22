import sys
import zoneinfo
from datetime import datetime, date, time
from typing import Dict, Any, Optional

from app.config import settings

TASHKENT_TZ = zoneinfo.ZoneInfo("Asia/Tashkent")

LESSON_WINDOW_START = time(18, 0)
LESSON_WINDOW_END = time(16, 0)

LESSON_1_TIME = time(18, 0)
LESSON_1_START = time(18, 0)
LESSON_1_END = time(16, 0)

LESSON_2_TIME = time(18, 0)
LESSON_2_START = time(18, 0)
LESSON_2_END = time(16, 0)


def is_force_open() -> bool:
    """Test rejimida barcha darslarni ochiq deb hisoblash."""
    if getattr(settings, "FORCE_LESSONS_OPEN_TEST", False):
        return True
    if "pytest" in sys.modules:
        return False
    return getattr(settings, "FORCE_LESSONS_OPEN", False)


def is_time_in_lesson_window(check_time: time) -> bool:
    """18:00 dan 16:00 gacha (22 soat) ochiq, 16:00 dan 18:00 gacha (2 soat) yopiq."""
    return check_time >= LESSON_WINDOW_START or check_time < LESSON_WINDOW_END


def get_tashkent_now() -> datetime:
    """Toshkent vaqti bo'yicha joriy vaqtni qaytaradi."""
    return datetime.now(TASHKENT_TZ)


def is_weekend(d: Optional[date] = None) -> bool:
    """Shanba (5) yoki yakshanba (6) dam olish kuni ekanligini tekshiradi."""
    if is_force_open():
        return False
    if d is None:
        d = get_tashkent_now().date()
    return d.weekday() in (5, 6)


def is_lesson_window_open(
    lesson: int = 1,
    target_date: Optional[date] = None,
    target_time: Optional[time] = None,
    now: Optional[datetime] = None
) -> bool:
    """
    Dars va sana uchun davomat/baho oynasi ochiqligini tekshiradi.
    Yagona 22 soatlik oyna: 18:00 dan keyingi kun 16:00 gacha ochiq (16:00 - 18:00 oralig'i yopiq).
    Shanba va yakshanba doim yopiq.
    """
    if is_force_open():
        return True

    current_now = now if now is not None else get_tashkent_now()
    check_date = target_date if target_date is not None else current_now.date()
    check_time = target_time if target_time is not None else current_now.time()

    # Agar boshqa sana bo'lsa yoki dam olish kuni bo'lsa - yopiq
    if check_date != current_now.date() or is_weekend(check_date):
        return False

    if lesson not in (1, 2):
        return False

    return is_time_in_lesson_window(check_time)


def is_exam_window_open(
    target_date: Optional[date] = None,
    target_time: Optional[time] = None,
    now: Optional[datetime] = None
) -> bool:
    """
    Imtihon ochish va baholash oynasini tekshiradi:
    - 18:00 dan 16:00 gacha (22 soat) OCHIQ
    - 16:00 dan 18:00 gacha YOPIQ
    - Shanba va yakshanba kunlari YOPIQ
    """
    if is_force_open():
        return True

    current_now = now if now is not None else get_tashkent_now()
    check_date = target_date if target_date is not None else current_now.date()
    check_time = target_time if target_time is not None else current_now.time()

    if check_date != current_now.date() or is_weekend(check_date):
        return False

    return is_time_in_lesson_window(check_time)


def get_lesson_window_status(now: Optional[datetime] = None) -> Dict[str, Any]:
    """
    Toshkent vaqti bo'yicha joriy holat, dars vaqti (18:00 - 16:00) va oyna holatini qaytaradi.
    """
    if now is None:
        now = get_tashkent_now()

    current_date = now.date()
    current_time_obj = now.time()
    weekend = is_weekend(current_date)

    force_open = is_force_open()

    if force_open:
        window_open = True
        weekend = False
    else:
        window_open = (not weekend) and is_time_in_lesson_window(current_time_obj)

    active_lesson = 1 if window_open else None

    return {
        "server_time": now.isoformat(),
        "date": str(current_date),
        "current_time": now.strftime("%H:%M"),
        "is_weekend": weekend,
        "active_lesson": active_lesson,
        "lesson1_open": window_open,
        "lesson2_open": window_open,
        "is_any_window_open": window_open,
        "lesson_1": {
            "lesson": 1,
            "time": LESSON_1_TIME.strftime("%H:%M"),
            "window_start": LESSON_WINDOW_START.strftime("%H:%M"),
            "window_end": LESSON_WINDOW_END.strftime("%H:%M"),
            "is_open": window_open
        },
        "lesson_2": {
            "lesson": 2,
            "time": LESSON_2_TIME.strftime("%H:%M"),
            "window_start": LESSON_WINDOW_START.strftime("%H:%M"),
            "window_end": LESSON_WINDOW_END.strftime("%H:%M"),
            "is_open": window_open
        }
    }
