import asyncio
from pathlib import Path
import logging
from contextlib import asynccontextmanager
from typing import AsyncGenerator

from fastapi import FastAPI, Request, HTTPException, status, Depends
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import JSONResponse
from aiogram.types import Update
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

BASE_DIR = Path(__file__).resolve().parent.parent
DIST_DIR = BASE_DIR / "web" / "dist"
STATIC_DIR = DIST_DIR if DIST_DIR.exists() else (BASE_DIR / "app" / "static")

from app.config import settings
from app.database import engine, get_db, async_session_maker
from app.redis import get_redis, close_redis
from app.bot.loader import bot, dp
from app.api.deps import get_current_admin
from app.api.routers import students, attendance, grades, sources, admin_auth, status, lessons, exams, teacher, portal
from app.services.attendance_service import finalize_pending_lessons

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s"
)
logger = logging.getLogger(__name__)


async def _lesson_finalizer_loop():
    while True:
        try:
            async with async_session_maker() as db:
                await finalize_pending_lessons(db)
        except asyncio.CancelledError:
            break
        except Exception as e:
            logger.warning(f"Lesson finalizer loop xatosi: {e}")
        await asyncio.sleep(60)


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncGenerator[None, None]:
    # Startup
    logger.info("Ilova ishga tushmoqda...")
    
    # 1. Bazani tekshirish
    async with engine.begin() as conn:
        await conn.execute(text("SELECT 1"))
        try:
            await conn.execute(text("ALTER TABLE students ADD COLUMN IF NOT EXISTS parent_phone VARCHAR(50);"))
        except Exception:
            pass
        try:
            await conn.execute(text("ALTER TABLE lessons ADD COLUMN IF NOT EXISTS homework TEXT;"))
        except Exception:
            pass
        # Admin parolini Inson.7 ga yangilash
        try:
            inson_hash = "29e272469f5f0774d45213bd29ef943d61ba824f386e8422cfe86d419fd8b684"
            await conn.execute(
                text("UPDATE admin_settings SET password_hash = :p_hash, updated_at = NOW() WHERE id = 1"),
                {"p_hash": inson_hash}
            )
        except Exception:
            pass
        # O'quvchi familyasini Rahmonaliyev Fazliddin ga yangilash
        try:
            await conn.execute(
                text("UPDATE students SET last_name = 'Rahmonaliyev' WHERE last_name = 'Raxmatullayev' AND first_name = 'Fazliddin'")
            )
        except Exception:
            pass
        # Yangi o'quvchilarni kiritish, Soibjonova -> Soyibjanova, Jurayev H -> Jo'rayev Humoyun va chetlatilgan 10 o'quvchini o'chirish
        try:
            await conn.execute(
                text("UPDATE students SET last_name = 'Soyibjanova' WHERE last_name = 'Soibjonova' AND first_name = 'Ruqiyaxon'")
            )
            # Jurayev H -> Jo'rayev Humoyun
            humoyun_exists = (await conn.execute(
                text("SELECT id FROM students WHERE last_name = 'Jo''rayev' AND first_name = 'Humoyun' LIMIT 1")
            )).fetchone()
            if not humoyun_exists:
                await conn.execute(
                    text(
                        "UPDATE students SET last_name = 'Jo''rayev', first_name = 'Humoyun' "
                        "WHERE last_name IN ('Jurayev', 'Joreyev', 'Jo''rayev', 'Jo‘rayev') AND first_name IN ('H', 'Humoyun')"
                    )
                )
            else:
                await conn.execute(
                    text("DELETE FROM students WHERE last_name IN ('Jurayev', 'Joreyev') AND first_name = 'H'")
                )

            # Ro'yxatdan chiqarilgan 10 ta o'quvchini bazadan o'chirish
            removed_students = [
                ("Aminov", "Olimjon"),
                ("Karimov", "Bexruzbek"),
                ("Muxammadiyev", "Muxammadjon"),
                ("Muxammadaliyev", "Muhammadjon"),
                ("Mo‘minjonov", "Jumanazar"),
                ("Mominjonov", "Jumanazar"),
                ("Mo‘minov", "Suxrobbek"),
                ("Mominov", "Suxrobbek"),
                ("Rixsitillayev", "Jaxongir"),
                ("Rixsitullayev", "Jahongir"),
                ("Tojiboev", "Islombek"),
                ("Tojiboyev", "Islombek"),
                ("To‘lqinov", "Alisherbek"),
                ("Tolqinov", "Alisher"),
                ("Xamidullayev", "Akbarshox"),
                ("Hamidullayev", "Akbarshox"),
                ("Yo‘ldashev", "Sarvarbek"),
                ("Yoldashev", "Sarvarbek"),
            ]
            for r_ln, r_fn in removed_students:
                await conn.execute(
                    text("DELETE FROM students WHERE LOWER(last_name) = LOWER(:ln) AND LOWER(first_name) = LOWER(:fn)"),
                    {"ln": r_ln, "fn": r_fn}
                )

            new_st_list = [
                ("Bunyodbek", "Rustamov", "8"),
                ("Asadbek", "Isaqov", "8"),
                ("Ruqiyaxon", "Soyibjanova", "9"),
                ("Biloliddin", "Axmadov", "9"),
                ("Abdulaziz", "Abduganiyev", "10"),
                ("Nurillo", "Toshtemirov", "10"),
                ("Elbek", "Gʻofurov", "10"),
                ("Abdushukur", "Toshpoʻlatov", "9"),
                ("Humoyun", "Jo'rayev", "9"),
                ("A", "Seytnazarov", "10"),
            ]
            for fn, ln, gr in new_st_list:
                res = await conn.execute(
                    text("SELECT 1 FROM students WHERE first_name = :fn AND last_name = :ln"),
                    {"fn": fn, "ln": ln}
                )
                if not res.first():
                    await conn.execute(
                        text("INSERT INTO students (first_name, last_name, grade, created_at) VALUES (:fn, :ln, :gr, NOW())"),
                        {"fn": fn, "ln": ln, "gr": gr}
                    )

            # Imtihon va o'quvchilar natijalarini kiritish
            try:
                await conn.execute(text("ALTER TABLE exam_grades DROP CONSTRAINT IF EXISTS ck_exam_grades_value;"))
                await conn.execute(text("ALTER TABLE exam_grades ADD CONSTRAINT ck_exam_grades_value CHECK (value >= 0 AND value <= 100);"))
            except Exception:
                pass

            exam_check = await conn.execute(
                text("SELECT id FROM exams WHERE name = 'To''g''ri javoblar testi' OR name = 'Test imtihoni' ORDER BY id DESC LIMIT 1")
            )
            exam_row = exam_check.fetchone()
            if exam_row:
                seeded_exam_id = exam_row[0]
            else:
                ex_res = await conn.execute(
                    text(
                        "INSERT INTO exams (date, lesson_no, name, topic, created_at) "
                        "VALUES (CURRENT_DATE, 1, 'To''g''ri javoblar testi', 'Imtihon test savollari natijalari', NOW()) "
                        "RETURNING id"
                    )
                )
                seeded_exam_id = ex_res.scalar()

            exam_scores = [
                ("Isaqov", "Asadbek", 8),
                ("Gʻofurov", "Elbek", 13),
                ("Xakimov", "Bexruzbek", 11),
                ("Rixsinboev", "Sardor", 15),
                ("Ortiqaliyev", "Raxmatillo", 13),
                ("Rustamov", "Bunyodbek", 6),
                ("Yo‘ldashev", "Muxammadrizo", 23),
                ("Jo'rayev", "Humoyun", 3),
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
                ("Mo‘ydinova", "Farzona", 25),
                ("Ergashev", "Nuriddin", 21),
                ("Umaraliyev", "Umar Ali", 25),
                ("Odiljonov", "Biloliddin", 13),
                ("Toshtemirov", "Nurillo", 10),
                ("Seytnazarov", "A", 19),
            ]

            for ln, fn, sc in exam_scores:
                st_res = await conn.execute(
                    text("SELECT id FROM students WHERE last_name = :ln AND first_name = :fn LIMIT 1"),
                    {"ln": ln, "fn": fn}
                )
                st_row = st_res.fetchone()
                if not st_row:
                    st_res = await conn.execute(
                        text("SELECT id FROM students WHERE last_name = :ln OR first_name = :fn LIMIT 1"),
                        {"ln": ln, "fn": fn}
                    )
                    st_row = st_res.fetchone()

                if st_row:
                    std_id = st_row[0]
                    eg_check = await conn.execute(
                        text("SELECT id FROM exam_grades WHERE exam_id = :eid AND student_id = :sid"),
                        {"eid": seeded_exam_id, "sid": std_id}
                    )
                    eg_row = eg_check.fetchone()
                    if eg_row:
                        await conn.execute(
                            text("UPDATE exam_grades SET value = :val WHERE id = :gid"),
                            {"val": sc, "gid": eg_row[0]}
                        )
                    else:
                        await conn.execute(
                            text(
                                "INSERT INTO exam_grades (exam_id, student_id, value, modifier, created_at) "
                                "VALUES (:eid, :sid, :val, NULL, NOW())"
                            ),
                            {"eid": seeded_exam_id, "sid": std_id, "val": sc}
                        )
        except Exception:
            pass
    logger.info("PostgreSQL ulanishi muvaffaqiyatli.")

    # 2. Redisni tekshirish va keshni tozalash
    redis = await get_redis()
    await redis.ping()
    try:
        keys = await redis.keys("rating:*")
        if keys:
            await redis.delete(*keys)
    except Exception:
        pass
    logger.info("Redis ulanishi muvaffaqiyatli.")

    # 3. Darslarni yakunlash background loopi
    finalizer_task = asyncio.create_task(_lesson_finalizer_loop())

    # 4. Botni ishga tushirish (Polling yoki Webhook)
    polling_task = None
    if getattr(settings, "BOT_MODE", "polling") == "polling":
        await bot.delete_webhook(drop_pending_updates=True)
        polling_task = asyncio.create_task(dp.start_polling(bot, allowed_updates=dp.resolve_used_update_types()))
        logger.info("Telegram bot Long Polling rejimida muvaffaqiyatli ishga tushdi.")
    else:
        webhook_url = f"{settings.WEBAPP_URL}/webhook/{settings.SECRET_PATH}"
        await bot.set_webhook(
            url=webhook_url,
            secret_token=settings.SECRET_TOKEN,
            drop_pending_updates=True,
            allowed_updates=dp.resolve_used_update_types()
        )
        logger.info(f"Telegram webhook ornatildi: {webhook_url}")

    yield

    # Shutdown
    logger.info("Ilova toxtatilmoqda...")
    if finalizer_task:
        finalizer_task.cancel()
        try:
            await finalizer_task
        except (asyncio.CancelledError, Exception):
            pass

    if polling_task:
        polling_task.cancel()
        try:
            await polling_task
        except (asyncio.CancelledError, Exception):
            pass
    else:
        try:
            await bot.delete_webhook(drop_pending_updates=True)
        except Exception as e:
            logger.error(f"Webhook ochirishda xatolik: {e}")

    await bot.session.close()
    await close_redis()
    await engine.dispose()
    logger.info("Barcha sessiyalar xavfsiz yopildi.")


app = FastAPI(
    title="Telegram Course Bot & Mini App API",
    lifespan=lifespan,
    docs_url=None,
    redoc_url=None
)

# CORS sozlamasi: Faqat o'z domeniga ruxsat
app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.WEBAPP_URL],
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allow_headers=["*"],
)


@app.middleware("http")
async def add_security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers["Content-Security-Policy"] = (
        "default-src 'self'; "
        "script-src 'self' https://telegram.org; "
        "style-src 'self'; "
        "frame-ancestors https://web.telegram.org https://*.telegram.org;"
    )
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-XSS-Protection"] = "1; mode=block"
    return response


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request: Request, exc: RequestValidationError):
    errors = exc.errors()
    logger.warning(f"Validatsiya xatosi [{request.method} {request.url.path}]: {errors}")
    messages = []
    for err in errors:
        msg = err.get("msg", "Noto'g'ri ma'lumot")
        err_type = err.get("type", "")
        if "json_invalid" in err_type:
            messages.append("Yuborilgan so'rov formati yaroqsiz (JSON decode error)")
        else:
            loc = " -> ".join(str(l) for l in err.get("loc", []) if l != "body")
            if loc:
                messages.append(f"{loc}: {msg}")
            else:
                messages.append(msg)
    return JSONResponse(
        status_code=422,
        content={"detail": "; ".join(messages) if messages else "Noto'g'ri ma'lumot kiritildi"}
    )


# Healthcheck
@app.get("/health", tags=["Health"])
async def health_check():
    return {"status": "ok"}


# Telegram Webhook endpoint
@app.post("/webhook/{secret_path}", include_in_schema=False)
async def telegram_webhook(
    secret_path: str,
    request: Request
):
    if secret_path != settings.SECRET_PATH:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Topilmadi"
        )

    telegram_token_header = request.headers.get("X-Telegram-Bot-Api-Secret-Token")
    if telegram_token_header != settings.SECRET_TOKEN:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Taqiqlangan so'rov"
        )

    body = await request.json()
    update = Update.model_validate(body, context={"bot": bot})
    await dp.feed_webhook_update(bot, update)
    return JSONResponse(status_code=status.HTTP_200_OK, content={"ok": True})


# API routerlarni ulash
app.include_router(status.router, prefix="/api/status", tags=["Status"])
app.include_router(admin_auth.router, prefix="/api/admin", tags=["Admin Auth"])
app.include_router(students.router, prefix="/api/students", tags=["Students"])
app.include_router(attendance.router, prefix="/api/attendance", tags=["Attendance"])
app.include_router(grades.router, prefix="/api/grades", tags=["Grades"])
app.include_router(sources.router, prefix="/api/sources", tags=["Sources"])
app.include_router(lessons.router, prefix="/api/lessons", tags=["Lessons"])
app.include_router(exams.router, prefix="/api/exams", tags=["Exams"])
app.include_router(teacher.router, prefix="/api/teacher", tags=["Teacher"])
app.include_router(portal.router, prefix="/api", tags=["Portal"])


@app.get("/api/rating", tags=["Students"])
async def get_rating_alias(
    limit: int = 3,
    db: AsyncSession = Depends(get_db),
    admin: dict = Depends(get_current_admin)
):
    from app.api.routers.students import get_students_rating
    return await get_students_rating(limit=limit, db=db, admin=admin)


# Mini App statik fayllari (/app)
app.mount("/app", StaticFiles(directory=str(STATIC_DIR), html=True), name="static_app")
