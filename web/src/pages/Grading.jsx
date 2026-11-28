import { useState, useEffect, useMemo } from "preact/hooks";
import { subscribeStatus, getStatus, fetchStatus } from "../store/status.js";
import { apiRequest } from "../lib/api.js";
import { formatName, matchStudentSearch, MONTH_NAMES_UZ } from "../lib/format.js";
import { showToast } from "../components/Toast.jsx";
import { Avatar } from "../components/Avatar.jsx";
import { WeekStrip } from "../components/WeekStrip.jsx";
import { MonthSheet } from "../components/MonthSheet.jsx";
import { Sheet } from "../components/Sheet.jsx";
import { SaveDock } from "../components/SaveDock.jsx";
import { setUnsavedChanges } from "../store/gradingDraft.js";
import { navigate } from "../router.js";

export function Grading({ lesson: initialLesson = 1 }) {
  const [status, setStatus] = useState(getStatus());
  const todayDate = status?.date || new Date().toISOString().slice(0, 10);

  // Standart tanlangan sana:
  // B7: Agar bugun shanba yoki yakshanba bo'lsa, standart tanlov = joriy haftaning JUMA kuni.
  const getDefaultDate = (todayStr, isWeekendDay) => {
    if (!isWeekendDay) return todayStr;
    const d = new Date(todayStr);
    const day = d.getDay(); // 0 is Sun, 6 is Sat
    const diffToFriday = day === 6 ? -1 : -2;
    d.setDate(d.getDate() + diffToFriday);
    return d.toISOString().slice(0, 10);
  };

  const isWeekendDay = Boolean(status?.is_weekend || status?.is_rest_day);
  const [selectedDate, setSelectedDate] = useState(() => getDefaultDate(todayDate, isWeekendDay));
  const [activeLesson, setActiveLesson] = useState(Number(initialLesson) || 1);

  // O'quvchilar va baholar
  const [gradesList, setGradesList] = useState([]);
  const [draftMap, setDraftMap] = useState({}); // { [student_id]: { value: number|null, status: string, late_minutes: number|null } }
  const [initialMap, setInitialMap] = useState({});
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  // UI holatlari
  const [lessonStage, setLessonStage] = useState("attendance"); // "attendance" | "grading"
  const [homeworkInput, setHomeworkInput] = useState("");
  const [search, setSearch] = useState("");
  const [selectedGrade, setSelectedGrade] = useState(null);
  const [expandedStudentId, setExpandedStudentId] = useState(null);
  const [monthSheetOpen, setMonthSheetOpen] = useState(false);

  // Dars boshlash Sheet
  const [startLessonSheetOpen, setStartLessonSheetOpen] = useState(false);
  const [topicInput, setTopicInput] = useState("");
  const [isStartingLesson, setIsStartingLesson] = useState(false);

  // Kech qolish modal/sheet
  const [lateSheetStudent, setLateSheetStudent] = useState(null);
  const [lateMinutesInput, setLateMinutesInput] = useState("15");

  // O'quvchi qo'shish Sheet
  const [addStudentSheetOpen, setAddStudentSheetOpen] = useState(false);
  const [newFirstName, setNewFirstName] = useState("");
  const [newLastName, setNewLastName] = useState("");
  const [newGrade, setNewGrade] = useState("");
  const [newParentPhone, setNewParentPhone] = useState("");
  const [newLessonSlots, setNewLessonSlots] = useState(Number(initialLesson) || 1);
  const [isAddingStudent, setIsAddingStudent] = useState(false);

  // Status obunasi
  useEffect(() => {
    return subscribeStatus((newStatus) => {
      setStatus(newStatus);
    });
  }, []);

  // Ma'lumotlarni yuklash
  const loadGrades = async () => {
    if (!selectedDate) return;
    try {
      setIsLoading(true);
      const data = await apiRequest(`/api/grades?date=${selectedDate}&lesson=${activeLesson}`);
      if (Array.isArray(data)) {
        setGradesList(data);
        const initM = {};
        for (const item of data) {
          initM[item.student_id] = {
            value: item.value,
            status: item.status,
            late_minutes: item.late_minutes
          };
        }
        setInitialMap(initM);
        setDraftMap(initM);
      }
    } catch (err) {
      showToast(err.message || "Baholarni yuklashda xatolik", "error");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadGrades();
  }, [selectedDate, activeLesson]);

  // Holat mashinasi (State machine)
  const isSelectedDateWeekend = useMemo(() => {
    if (Boolean(status?.lesson_1?.is_open || status?.lesson_2?.is_open)) return false;
    if (!selectedDate) return false;
    const d = new Date(selectedDate);
    const day = d.getDay();
    return day === 0 || day === 6;
  }, [selectedDate, status]);

  const isToday = selectedDate === todayDate;
  const currentLessonInfo = activeLesson === 1 ? status?.lesson_1 : status?.lesson_2;
  const isLessonWindowOpen = isToday && (!isWeekendDay || Boolean(currentLessonInfo?.is_open)) && Boolean(currentLessonInfo?.is_open);
  const isLessonStarted = Boolean(currentLessonInfo?.is_started);

  let pageState = "CLOSED";
  if (isSelectedDateWeekend) {
    pageState = "REST_DAY";
  } else if (isToday) {
    if (!isLessonWindowOpen) {
      pageState = "CLOSED";
    } else if (!isLessonStarted) {
      pageState = "NOT_STARTED";
    } else {
      pageState = "OPEN";
    }
  } else {
    pageState = "CLOSED";
  }

  // O'zgarishlar borligini tekshirish
  const hasChanges = useMemo(() => {
    if (pageState !== "OPEN") return false;
    for (const sid of Object.keys(draftMap)) {
      const cur = draftMap[sid];
      const init = initialMap[sid];
      if (!init) return true;
      if (cur.value !== init.value || cur.status !== init.status || cur.late_minutes !== init.late_minutes) {
        return true;
      }
    }
    return false;
  }, [draftMap, initialMap, pageState]);

  // Unsaved changes global holatini sinxronlashtirish
  useEffect(() => {
    setUnsavedChanges(hasChanges);
    return () => {
      setUnsavedChanges(false);
    };
  }, [hasChanges]);

  // Baho yoki kech qoldi qo'yilganlar soni
  const gradedCount = useMemo(() => {
    let count = 0;
    for (const sid of Object.keys(draftMap)) {
      const cur = draftMap[sid];
      if (cur && (cur.value !== null || cur.status === "late")) {
        count++;
      }
    }
    return count;
  }, [draftMap]);

  // Mavjud sinflar
  const uniqueGrades = useMemo(() => {
    const s = new Set();
    for (const g of gradesList) {
      if (g.grade && g.grade.trim()) s.add(g.grade.trim());
    }
    return Array.from(s).sort();
  }, [gradesList]);

  // Filtrlangan o'quvchilar
  const filteredStudents = useMemo(() => {
    return gradesList
      .filter((s) => {
        if (selectedGrade !== null && s.grade !== selectedGrade) return false;
        if (search && !matchStudentSearch(s, search)) return false;
        return true;
      })
      .sort((a, b) => {
        const nameA = formatName(a.last_name, a.first_name).toLowerCase();
        const nameB = formatName(b.last_name, b.first_name).toLowerCase();
        return nameA.localeCompare(nameB);
      });
  }, [gradesList, selectedGrade, search]);

  // O'quvchi qatorini bosish (akkordeon ochish/yopish)
  const handleStudentClick = (studentId) => {
    if (pageState !== "OPEN") return;
    const cur = draftMap[studentId] || {};
    if (lessonStage === "grading" && cur.status === "absent") {
      showToast("O'quvchi kelmagan, baholab bo'lmaydi", "warn");
      return;
    }
    setExpandedStudentId((prev) => (prev === studentId ? null : studentId));
  };

  // Davomatda (-) Kelmadi holatini o'zgartirish
  const handleToggleAbsent = (studentId) => {
    setDraftMap((prev) => {
      const cur = prev[studentId] || {};
      const isAbsent = cur.status === "absent";
      return {
        ...prev,
        [studentId]: {
          ...cur,
          status: isAbsent ? "present" : "absent",
          value: isAbsent ? cur.value : null,
          late_minutes: isAbsent ? cur.late_minutes : null
        }
      };
    });
  };

  // Davomatni saqlash va Baholash bosqichiga o'tish
  const handleSaveAttendance = async () => {
    setIsSaving(true);
    try {
      const items = gradesList.map((s) => {
        const cur = draftMap[s.student_id] || { value: null, status: "present", late_minutes: null };
        return {
          student_id: s.student_id,
          value: cur.value,
          status: cur.status || "present",
          late_minutes: cur.late_minutes
        };
      });

      await apiRequest("/api/grades", {
        method: "PUT",
        body: {
          date: selectedDate,
          lesson: activeLesson,
          items
        }
      });

      showToast("Davomat saqlandi, baholashga o'tildi", "success");
      setInitialMap({ ...draftMap });
      setUnsavedChanges(false);
      setLessonStage("grading");
    } catch (err) {
      showToast(err.message || "Davomatni saqlashda xatolik", "error");
    } finally {
      setIsSaving(false);
    }
  };

  // Baho tanlash (1..5)
  const handleSelectGrade = (studentId, val) => {
    setDraftMap((prev) => {
      const cur = prev[studentId] || {};
      const newVal = cur.value === val ? null : val;
      const newStatus = newVal !== null ? "present" : cur.late_minutes ? "late" : "present";
      return {
        ...prev,
        [studentId]: {
          ...cur,
          value: newVal,
          status: newStatus,
          late_minutes: newStatus === "late" ? cur.late_minutes : null
        }
      };
    });
  };

  // Bahoni tozalash
  const handleClearGrade = (studentId) => {
    setDraftMap((prev) => ({
      ...prev,
      [studentId]: {
        value: null,
        status: "present",
        late_minutes: null
      }
    }));
  };

  // Kech qoldi belgilash
  const handleOpenLateSheet = (studentId) => {
    const cur = draftMap[studentId] || {};
    setLateSheetStudent(studentId);
    setLateMinutesInput(cur.late_minutes ? String(cur.late_minutes) : "15");
  };

  const handleSaveLate = (e) => {
    e.preventDefault();
    const mins = parseInt(lateMinutesInput, 10);
    if (!mins || mins < 1 || mins > 600) {
      showToast("Kech qolish daqiqasi 1 dan 600 gacha bo'lishi shart", "warn");
      return;
    }

    setDraftMap((prev) => {
      const cur = prev[lateSheetStudent] || {};
      return {
        ...prev,
        [lateSheetStudent]: {
          ...cur,
          status: "late",
          late_minutes: mins
        }
      };
    });
    setLateSheetStudent(null);
  };

  // Saqlash (Bulk Save - Baholar va Uy ishi)
  const handleSaveAll = async () => {
    setIsSaving(true);
    try {
      const items = gradesList.map((s) => {
        const cur = draftMap[s.student_id] || { value: null, status: "absent", late_minutes: null };
        return {
          student_id: s.student_id,
          value: cur.value,
          status: cur.status || "present",
          late_minutes: cur.late_minutes
        };
      });

      await apiRequest("/api/grades", {
        method: "PUT",
        body: {
          date: selectedDate,
          lesson: activeLesson,
          homework: homeworkInput.trim() || null,
          items
        }
      });

      showToast("Baholar va dars saqlandi", "success");
      setInitialMap({ ...draftMap });
      setUnsavedChanges(false);
      await fetchStatus();
      navigate("teacher");
    } catch (err) {
      showToast(err.message || "Saqlashda xatolik yuz berdi", "error");
    } finally {
      setIsSaving(false);
    }
  };

  // O'quvchi qo'shish
  const handleAddStudent = async (e) => {
    e.preventDefault();
    const cleanFirst = newFirstName.trim();
    const cleanLast = newLastName.trim();
    const cleanGrade = newGrade.trim();
    const cleanPhone = newParentPhone.trim();

    if (!cleanFirst) {
      showToast("Ismni kiriting", "warn");
      return;
    }
    if (!newLessonSlots) {
      showToast("Qaysi darsga qatnashishi tanlanishi shart", "warn");
      return;
    }

    setIsAddingStudent(true);
    try {
      const createdStudent = await apiRequest("/api/students", {
        method: "POST",
        body: {
          first_name: cleanFirst,
          last_name: cleanLast || null,
          grade: cleanGrade || null,
          parent_phone: cleanPhone || null,
          lesson_slots: newLessonSlots
        }
      });
      showToast("O'quvchi qo'shildi", "success");
      setAddStudentSheetOpen(false);
      setNewFirstName("");
      setNewLastName("");
      setNewGrade("");
      setNewParentPhone("");
      setNewLessonSlots(activeLesson);

      if (createdStudent && createdStudent.id) {
        const newItem = {
          id: null,
          student_id: createdStudent.id,
          date: selectedDate,
          lesson: activeLesson,
          kind: "daily",
          value: null,
          status: "present",
          late_minutes: null,
          first_name: createdStudent.first_name,
          last_name: createdStudent.last_name || "",
          grade: createdStudent.grade,
          lesson_slots: createdStudent.lesson_slots,
          student_name: `${createdStudent.last_name || ""} ${createdStudent.first_name}`.trim()
        };
        setGradesList((prev) => {
          if (prev.some(s => s.student_id === createdStudent.id)) return prev;
          return [newItem, ...prev];
        });
        setDraftMap((prev) => ({
          ...prev,
          [createdStudent.id]: { value: null, status: "present", late_minutes: null }
        }));
      }

      // Mavjud draft baholarini saqlagan holda yangi o'quvchilar ro'yxatini yuklash
      const data = await apiRequest(`/api/grades?date=${selectedDate}&lesson=${activeLesson}`);
      if (Array.isArray(data)) {
        setGradesList(data);
        const initM = {};
        for (const item of data) {
          initM[item.student_id] = {
            value: item.value,
            status: item.status,
            late_minutes: item.late_minutes
          };
        }
        setInitialMap((prevInit) => ({ ...initM, ...prevInit }));
        setDraftMap((prevDraft) => ({ ...initM, ...prevDraft }));
      }
    } catch (err) {
      showToast(err.message || "O'quvchi qo'shishda xatolik", "error");
    } finally {
      setIsAddingStudent(false);
    }
  };

  // Darsni boshlash
  const handleStartLesson = async (e) => {
    e.preventDefault();
    const cleanTopic = topicInput.trim();
    if (!cleanTopic) {
      showToast("Mavzuni kiriting", "warn");
      return;
    }

    setIsStartingLesson(true);
    try {
      await apiRequest("/api/lessons", {
        method: "POST",
        body: {
          lesson_no: activeLesson,
          topic: cleanTopic
        }
      });
      showToast("Dars boshlandi", "success");
      setStartLessonSheetOpen(false);
      await fetchStatus();
      await loadGrades();
    } catch (err) {
      showToast(err.message || "Darsni boshlashda xatolik", "error");
    } finally {
      setIsStartingLesson(false);
    }
  };

  // Oy sarlavhasi
  const currentMonthNum = parseInt(selectedDate.slice(5, 7), 10);
  const currentYearNum = parseInt(selectedDate.slice(0, 4), 10);
  const monthName = MONTH_NAMES_UZ[currentMonthNum - 1] || "";

  return (
    <div class="grading-page">
      {/* Ixcham tepa blok (B5: <= 168px) */}
      <div class="grading-top-compact">
        {/* Sarlavha va oy tanlash */}
        <div class="grading-header-row">
          <h2 class="home-title" style={{ margin: 0 }}>Baholash</h2>
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <button
              type="button"
              class="add-student-quick-btn"
              onClick={() => {
                setNewLessonSlots(activeLesson);
                setAddStudentSheetOpen(true);
              }}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                <line x1="12" y1="5" x2="12" y2="19"></line>
                <line x1="5" y1="12" x2="19" y2="12"></line>
              </svg>
              <span>+ O'quvchi</span>
            </button>
            <button
              type="button"
              class="month-picker-btn"
              onClick={() => {
                if (hasChanges) {
                  showToast("Avval o'zgarishlarni saqlang", "warn");
                  return;
                }
                setMonthSheetOpen(true);
              }}
            >
              <span>{monthName} {currentYearNum}</span>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                <polyline points="6 9 12 15 18 9"></polyline>
              </svg>
            </button>
          </div>
        </div>

        {/* 5 kunlik hafta lentasi (B7) */}
        <WeekStrip
          selectedDate={selectedDate}
          todayDate={todayDate}
          onSelectDate={(newDate) => {
            if (newDate === selectedDate) return;
            if (hasChanges) {
              showToast("Avval o'zgarishlarni saqlang", "warn");
              return;
            }
            setSelectedDate(newDate);
            setExpandedStudentId(null);
          }}
        />

        {/* Dars tanlash va hisob qatori (B5) */}
        <div class="grading-controls-row">
          <div class="grading-lesson-pills">
            <button
              type="button"
              class={`grading-lesson-pill ${activeLesson === 1 ? "active" : ""}`}
              onClick={() => {
                if (activeLesson === 1) return;
                if (hasChanges) {
                  showToast("Avval o'zgarishlarni saqlang", "warn");
                  return;
                }
                setActiveLesson(1);
                setExpandedStudentId(null);
              }}
            >
              1-dars
            </button>
            <button
              type="button"
              class={`grading-lesson-pill ${activeLesson === 2 ? "active" : ""}`}
              onClick={() => {
                if (activeLesson === 2) return;
                if (hasChanges) {
                  showToast("Avval o'zgarishlarni saqlang", "warn");
                  return;
                }
                setActiveLesson(2);
                setExpandedStudentId(null);
              }}
            >
              2-dars
            </button>
          </div>

          <span class="grading-count-chip">
            Baho qo'yilgan: {gradedCount} / {gradesList.length}
          </span>
        </div>

        {currentLessonInfo?.topic && (
          <div style={{ margin: "8px 0 2px", padding: "8px 12px", background: "var(--surface)", border: "1px solid var(--border)", borderRadius: "8px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div>
              <span style={{ fontSize: "11px", color: "var(--muted)", display: "block" }}>Mavzu:</span>
              <span style={{ fontSize: "13px", fontWeight: "600" }}>{currentLessonInfo.topic}</span>
            </div>
            <button
              type="button"
              class="btn-link"
              style={{ fontSize: "12px", color: "var(--brand)" }}
              onClick={() => {
                setTopicInput(currentLessonInfo.topic);
                setStartLessonSheetOpen(true);
              }}
            >
              Tahrirlash
            </button>
          </div>
        )}

        <div style={{ display: "flex", gap: "8px", marginTop: "8px" }}>
          <button
            type="button"
            class={`filter-chip ${lessonStage === "attendance" ? "active" : ""}`}
            style={{ flex: 1, height: "36px", justifyContent: "center", fontWeight: "600" }}
            onClick={() => setLessonStage("attendance")}
          >
            1. Davomat
          </button>
          <button
            type="button"
            class={`filter-chip ${lessonStage === "grading" ? "active" : ""}`}
            style={{ flex: 1, height: "36px", justifyContent: "center", fontWeight: "600" }}
            onClick={() => setLessonStage("grading")}
          >
            2. Baholash
          </button>
        </div>

        {lessonStage === "attendance" && (
          <div style={{ marginTop: "8px" }}>
            <button
              type="button"
              class="add-student-banner-btn"
              onClick={() => {
                setNewLessonSlots(activeLesson);
                setAddStudentSheetOpen(true);
              }}
              style={{
                width: "100%",
                padding: "9px 12px",
                background: "var(--brand, #E4002B)",
                color: "#FFFFFF",
                border: "none",
                borderRadius: "10px",
                fontSize: "13px",
                fontWeight: "700",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: "6px",
                cursor: "pointer"
              }}
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                <line x1="12" y1="5" x2="12" y2="19"></line>
                <line x1="5" y1="12" x2="19" y2="12"></line>
              </svg>
              <span>+ O'quvchi qo'shish</span>
            </button>
          </div>
        )}
      </div>

      {/* Holat kartalari (B6) */}
      {pageState === "REST_DAY" && (
        <div class="grading-state-card">
          <span class="grading-state-title">Bugun dam olish kuni</span>
          <span class="grading-state-desc">Shanba va yakshanba kunlari darslar o'tilmaydi</span>
        </div>
      )}

      {pageState === "NOT_STARTED" && (
        <div class="grading-state-card">
          <span class="grading-state-title">Dars hali boshlanmagan</span>
          <span class="grading-state-desc">Baholash uchun avval dars mavzusini kiriting</span>
          <button
            type="button"
            class="start-lesson-btn"
            style={{ height: "40px", padding: "0 20px" }}
            onClick={() => {
              setTopicInput("");
              setStartLessonSheetOpen(true);
            }}
          >
            Darsni boshlash
          </button>
        </div>
      )}

      {/* Qidiruv va sinf filtri */}
      <div class="search-bar-wrap">
        <input
          type="text"
          class="search-input"
          placeholder="O'quvchini qidirish..."
          value={search}
          onInput={(e) => setSearch(e.target.value)}
        />
      </div>

      {uniqueGrades.length >= 2 && (
        <div class="filter-chips-row">
          <button
            type="button"
            class={`filter-chip ${selectedGrade === null ? "active" : ""}`}
            onClick={() => setSelectedGrade(null)}
          >
            Hammasi
          </button>
          {uniqueGrades.map((g) => (
            <button
              key={g}
              type="button"
              class={`filter-chip ${selectedGrade === g ? "active" : ""}`}
              onClick={() => setSelectedGrade(g)}
            >
              {g}-sinf
            </button>
          ))}
        </div>
      )}

      {/* O'quvchilar baholash ro'yxati */}
      <div class="grading-card-list">
        {isLoading ? (
          <div style={{ padding: "30px", textAlign: "center", color: "var(--muted)" }}>
            Yuklanmoqda...
          </div>
        ) : filteredStudents.length === 0 ? (
          <div style={{ padding: "30px", textAlign: "center", color: "var(--muted)" }}>
            O'quvchilar topilmadi
          </div>
        ) : (
          filteredStudents.map((student) => {
            const draft = draftMap[student.student_id] || {};
            const val = draft.value;
            const isAbsent = draft.status === "absent";
            const isLate = draft.status === "late";
            const isExpanded = expandedStudentId === student.student_id;

            return (
              <div
                key={student.student_id}
                class="grading-student-wrapper"
                style={lessonStage === "grading" && isAbsent ? { opacity: 0.5, filter: "grayscale(0.7)" } : {}}
              >
                {/* Asosiy qator (B12: ism 2 qatorga ruxsat, o'ng blok <= 112px) */}
                <div
                  class="grading-student-row"
                  onClick={() => handleStudentClick(student.student_id)}
                >
                  <div class="grading-student-left">
                    <Avatar
                      lastName={student.last_name}
                      firstName={student.first_name}
                      size={36}
                    />
                    <div style={{ display: "flex", alignItems: "center", gap: "6px", overflow: "hidden" }}>
                      <span class="grading-student-name">
                        {formatName(student.last_name, student.first_name)}
                      </span>
                      {student.lesson_slots === null && (
                        <span class="slot-badge-chip slot-badge-unset" title="Dars belgilanmagan">?</span>
                      )}
                    </div>
                  </div>

                  <div class="grading-student-right">
                    {lessonStage === "attendance" ? (
                      <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleToggleAbsent(student.student_id);
                          }}
                          style={{
                            padding: "6px 12px",
                            borderRadius: "16px",
                            fontSize: "12px",
                            fontWeight: "600",
                            cursor: "pointer",
                            border: isAbsent ? "none" : "1px solid var(--border)",
                            background: isAbsent ? "var(--brand, #dc2626)" : "rgba(0,0,0,0.06)",
                            color: isAbsent ? "#ffffff" : "var(--text)"
                          }}
                        >
                          {isAbsent ? "Kelmadi (-)" : "(-) Kelmadi"}
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenLateSheet(student.student_id);
                          }}
                          style={{
                            padding: "6px 8px",
                            borderRadius: "16px",
                            fontSize: "11px",
                            cursor: "pointer",
                            border: "1px solid var(--border)",
                            background: isLate ? "rgba(234, 88, 12, 0.15)" : "var(--surface)",
                            color: isLate ? "#ea580c" : "var(--muted)"
                          }}
                        >
                          {isLate ? `+${draft.late_minutes} daq` : "Kech"}
                        </button>
                      </div>
                    ) : isAbsent ? (
                      <span class="grade-absent-chip" style={{ background: "rgba(220, 38, 38, 0.1)", color: "#dc2626", fontWeight: "600" }}>
                        Kelmadi
                      </span>
                    ) : val !== null && val !== undefined ? (
                      <span class={`grade-val-chip val-${val}`}>{val}</span>
                    ) : isLate ? (
                      <span class="grade-late-chip">
                        +{draft.late_minutes || 15} daq
                      </span>
                    ) : pageState === "OPEN" ? (
                      <span class="grade-neutral-chip">Baho yo'q</span>
                    ) : (
                      <span class="grade-absent-chip">Kelmadi</span>
                    )}
                  </div>
                </div>

                {/* Inline akkordeon (faqat dars ochiq bo'lsa, kelgan bo'lsa va bosilgan bo'lsa) */}
                {isExpanded && pageState === "OPEN" && !isAbsent && (
                  <div class="grading-accordion-panel">
                    <div class="grade-buttons-row">
                      {[1, 2, 3, 4, 5].map((num) => (
                        <button
                          key={num}
                          type="button"
                          class={`btn-grade-val ${val === num ? "selected" : ""}`}
                          onClick={() => handleSelectGrade(student.student_id, num)}
                        >
                          {num}
                        </button>
                      ))}
                    </div>

                    <div class="grade-sub-actions">
                      <button
                        type="button"
                        class={`btn-late-action ${isLate ? "active" : ""}`}
                        onClick={() => handleOpenLateSheet(student.student_id)}
                      >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                          <circle cx="12" cy="12" r="10"></circle>
                          <polyline points="12 6 12 12 16 14"></polyline>
                        </svg>
                        <span>{isLate ? `+${draft.late_minutes} daq` : "Kech qoldi"}</span>
                      </button>

                      {(val !== null || isLate) && (
                        <button
                          type="button"
                          class="btn-clear-grade"
                          onClick={() => handleClearGrade(student.student_id)}
                        >
                          Bahoni tozalash
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {lessonStage === "grading" && pageState === "OPEN" && (
        <div class="form-group" style={{ margin: "16px 0 70px" }}>
          <label class="form-label" style={{ fontWeight: "600", fontSize: "14px" }}>
            Mavzu haqida uy ishi (o'qituvchi o'zi uchun eslatma)
          </label>
          <textarea
            class="form-input"
            style={{ minHeight: "80px", resize: "vertical", width: "100%", boxSizing: "border-box" }}
            placeholder="Masalan: 45-mashq, yangi lug'atlarni yodlash..."
            value={homeworkInput}
            onInput={(e) => setHomeworkInput(e.target.value)}
          />
        </div>
      )}

      {/* Yagona Saqlash paneli (SaveDock) - Tab ustiga qadalgan (B4) */}
      {pageState === "OPEN" && (
        <SaveDock
          visible={true}
          disabled={false}
          loading={isSaving}
          text={lessonStage === "attendance" ? "Davomatni saqlash va Baholashga o'tish" : "Saqlash va Profilga o'tish"}
          onSave={lessonStage === "attendance" ? handleSaveAttendance : handleSaveAll}
        />
      )}

      {/* Dars boshlash Sheet */}
      <Sheet
        isOpen={startLessonSheetOpen}
        onClose={() => setStartLessonSheetOpen(false)}
        title={`${activeLesson}-dars mavzusi`}
      >
        <form class="start-lesson-form" onSubmit={handleStartLesson}>
          <input
            type="text"
            placeholder="Mavzuni kiriting"
            value={topicInput}
            onInput={(e) => setTopicInput(e.target.value)}
            required
            autoFocus
          />
          <button
            type="submit"
            class="start-lesson-btn"
            disabled={isStartingLesson || !topicInput.trim()}
          >
            {isStartingLesson ? "Boshlanmoqda..." : "Darsni boshlash"}
          </button>
        </form>
      </Sheet>

      {/* Kech qolish daqiqasini kiritish Sheet */}
      <Sheet
        isOpen={Boolean(lateSheetStudent)}
        onClose={() => setLateSheetStudent(null)}
        title="Kech qolish vaqti"
      >
        <form class="start-lesson-form" onSubmit={handleSaveLate}>
          <div class="form-group">
            <label class="form-label">Daqiqa (1 - 600)</label>
            <input
              type="number"
              class="form-input"
              value={lateMinutesInput}
              onInput={(e) => setLateMinutesInput(e.target.value)}
              min="1"
              max="600"
              required
            />
          </div>

          <div class="quick-amount-chips">
            <button
              type="button"
              class="quick-chip"
              onClick={() => setLateMinutesInput("15")}
            >
              +15 daqiqa
            </button>
            <button
              type="button"
              class="quick-chip"
              onClick={() => setLateMinutesInput("30")}
            >
              +30 daqiqa
            </button>
            <button
              type="button"
              class="quick-chip"
              onClick={() => setLateMinutesInput("45")}
            >
              +45 daqiqa
            </button>
          </div>

          <button type="submit" class="start-lesson-btn">
            Saqlash
          </button>
        </form>
      </Sheet>

      {/* O'quvchi qo'shish Sheet */}
      <Sheet
        isOpen={addStudentSheetOpen}
        onClose={() => setAddStudentSheetOpen(false)}
        title="O'quvchi qo'shish"
      >
        <form class="start-lesson-form" onSubmit={handleAddStudent}>
          <div class="form-group">
            <label class="form-label">Ism *</label>
            <input
              type="text"
              class="form-input"
              placeholder="Ism"
              value={newFirstName}
              onInput={(e) => setNewFirstName(e.target.value)}
              required
            />
          </div>

          <div class="form-group">
            <label class="form-label">Familya</label>
            <input
              type="text"
              class="form-input"
              placeholder="Familya"
              value={newLastName}
              onInput={(e) => setNewLastName(e.target.value)}
            />
          </div>

          <div class="form-group">
            <label class="form-label">Sinf</label>
            <input
              type="text"
              class="form-input"
              placeholder="Masalan: 8-A"
              value={newGrade}
              onInput={(e) => setNewGrade(e.target.value)}
            />
          </div>

          <div class="form-group">
            <label class="form-label">Ota-onasi telefon raqami</label>
            <input
              type="tel"
              class="form-input"
              placeholder="+998901234567"
              value={newParentPhone}
              onInput={(e) => setNewParentPhone(e.target.value)}
            />
          </div>

          <div class="form-group">
            <label class="form-label">Qaysi darsga *</label>
            <div class="slot-selection-chips">
              <button
                type="button"
                class={`slot-select-btn ${newLessonSlots === 1 ? "active" : ""}`}
                onClick={() => setNewLessonSlots(1)}
              >
                1-dars
              </button>
              <button
                type="button"
                class={`slot-select-btn ${newLessonSlots === 2 ? "active" : ""}`}
                onClick={() => setNewLessonSlots(2)}
              >
                2-dars
              </button>
              <button
                type="button"
                class={`slot-select-btn ${newLessonSlots === 3 ? "active" : ""}`}
                onClick={() => setNewLessonSlots(3)}
              >
                Ikkalasi
              </button>
            </div>
          </div>

          <button
            type="submit"
            class="start-lesson-btn"
            disabled={isAddingStudent || !newFirstName.trim()}
          >
            {isAddingStudent ? "Qo'shilmoqda..." : "Qo'shish"}
          </button>
        </form>
      </Sheet>

      {/* Oy tanlash Sheet */}
      <MonthSheet
        isOpen={monthSheetOpen}
        onClose={() => setMonthSheetOpen(false)}
        currentYear={currentYearNum}
        selectedMonth={currentMonthNum}
        onSelectMonth={(monthNum, yearNum) => {
          if (hasChanges) {
            showToast("Avval o'zgarishlarni saqlang", "warn");
            return;
          }
          const mStr = String(monthNum).padStart(2, "0");
          // Oyning birinchi dushanbasiga yoki 1-kuniga o'tish
          const newD = `${yearNum}-${mStr}-01`;
          setSelectedDate(newD);
        }}
      />
    </div>
  );
}
