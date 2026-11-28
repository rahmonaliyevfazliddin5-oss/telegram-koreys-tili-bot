import { useState, useEffect } from "preact/hooks";
import { fetchPortalLeaderboard, fetchPortalLatestExam } from "./portalApi.js";
import { PortalPodium } from "./PortalPodium.jsx";
import { PortalStudentDetail } from "./PortalStudentDetail.jsx";

export function PortalRating() {
  const [activeTab, setActiveTab] = useState("leaderboard"); // leaderboard, exam
  const [students, setStudents] = useState([]);
  const [latestExam, setLatestExam] = useState(null);
  const [showAllExamStudents, setShowAllExamStudents] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [search, setSearch] = useState("");
  const [selectedStudentId, setSelectedStudentId] = useState(null);

  useEffect(() => {
    loadData();
  }, [activeTab]);

  const loadData = () => {
    setLoading(true);
    setError(null);
    if (activeTab === "leaderboard") {
      fetchPortalLeaderboard()
        .then((data) => {
          setStudents(data.students || []);
          setLoading(false);
        })
        .catch((err) => {
          setError(err.message || "Reytingni yuklab bo'lmadi");
          setLoading(false);
        });
    } else {
      fetchPortalLatestExam()
        .then((data) => {
          setLatestExam(data);
          setLoading(false);
        })
        .catch((err) => {
          setError(err.message || "Imtihon natijalarini yuklab bo'lmadi");
          setLoading(false);
        });
    }
  };

  const filteredStudents = students.filter((s) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    const fullName = `${s.first_name} ${s.last_name || ""} ${s.grade || ""}`.toLowerCase();
    return fullName.includes(q);
  });

  const filteredExamStudents = (latestExam?.students || []).filter((s) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    const fullName = `${s.first_name} ${s.last_name || ""} ${s.grade || ""}`.toLowerCase();
    return fullName.includes(q);
  });

  const topThree = students.slice(0, 3);
  const topFourExam = latestExam?.podium || [];

  return (
    <div>
      {/* Tab Switcher: Umumiy reyting va Imtihon natijalari */}
      <div style={{
        display: "flex",
        background: "#F3E8E9",
        padding: "4px",
        borderRadius: "12px",
        marginBottom: "14px",
        gap: "4px"
      }}>
        <button
          type="button"
          onClick={() => { setActiveTab("leaderboard"); setSearch(""); }}
          style={{
            flex: 1,
            padding: "9px 12px",
            border: "none",
            borderRadius: "9px",
            fontSize: "13px",
            fontWeight: "700",
            cursor: "pointer",
            background: activeTab === "leaderboard" ? "#FFFFFF" : "transparent",
            color: activeTab === "leaderboard" ? "#E4002B" : "#6B7280",
            boxShadow: activeTab === "leaderboard" ? "0 2px 6px rgba(0,0,0,0.06)" : "none",
            transition: "all 0.15s ease"
          }}
        >
          Umumiy reyting
        </button>
        <button
          type="button"
          onClick={() => { setActiveTab("exam"); setSearch(""); }}
          style={{
            flex: 1,
            padding: "9px 12px",
            border: "none",
            borderRadius: "9px",
            fontSize: "13px",
            fontWeight: "700",
            cursor: "pointer",
            background: activeTab === "exam" ? "#FFFFFF" : "transparent",
            color: activeTab === "exam" ? "#E4002B" : "#6B7280",
            boxShadow: activeTab === "exam" ? "0 2px 6px rgba(0,0,0,0.06)" : "none",
            transition: "all 0.15s ease"
          }}
        >
          Imtihon natijalari
        </button>
      </div>

      {/* Search Bar */}
      <div class="portal-search-box">
        <svg class="portal-search-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <circle cx="11" cy="11" r="8"></circle>
          <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
        </svg>
        <input
          type="text"
          class="portal-search-input"
          placeholder="O'quvchi ismi yoki familiyasi..."
          value={search}
          onInput={(e) => setSearch(e.target.value)}
        />
      </div>

      {loading ? (
        <div style={{ textAlign: "center", padding: "50px 0", color: "#94A3B8" }}>
          Yuklanmoqda...
        </div>
      ) : error ? (
        <div style={{ textAlign: "center", padding: "40px 0", color: "#EF4444" }}>
          {error}
        </div>
      ) : activeTab === "leaderboard" ? (
        <div>
          {/* Top 3 Podium (agar qidiruv bo'sh bo'lsa) */}
          {!search.trim() && topThree.length > 0 && (
            <PortalPodium
              topStudents={topThree}
              title="Yetakchilar (Top 3)"
              scoreLabel="Jami ballar"
              onSelectStudent={(s) => setSelectedStudentId(s.id)}
            />
          )}

          {/* Leaderboard List Header */}
          <div class="portal-card-header" style={{ marginTop: "12px" }}>
            <h3 class="portal-card-title">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#F59E0B" stroke-width="2">
                <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon>
              </svg>
              Umumiy reyting ({filteredStudents.length})
            </h3>
          </div>

          {filteredStudents.length === 0 ? (
            <div style={{ textAlign: "center", padding: "30px 0", color: "#64748B" }}>
              O'quvchi topilmadi
            </div>
          ) : (
            <div>
              {filteredStudents.map((st) => (
                <div
                  key={st.id}
                  class="portal-list-item"
                  onClick={() => setSelectedStudentId(st.id)}
                >
                  <div class="portal-item-left">
                    <div class={`portal-rank-num ${st.rank <= 3 ? "top-rank" : ""}`}>
                      {st.rank}
                    </div>
                    <div>
                      <div class="portal-item-name">
                        {st.first_name} {st.last_name || ""}
                      </div>
                      <div class="portal-item-sub">
                        {st.grade || "Sinf belgilanmagan"}
                      </div>
                    </div>
                  </div>
                  <div class="portal-item-right">
                    <div class="portal-score-pill">
                      {st.total_score} ball
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        /* Imtihon natijalari tab */
        <div>
          {/* Exam info badge */}
          {latestExam && (
            <div style={{
              background: "#FFFFFF",
              border: "1px solid #F3E8E9",
              borderRadius: "14px",
              padding: "12px 16px",
              marginBottom: "14px",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center"
            }}>
              <div>
                <div style={{ fontSize: "14px", fontWeight: "700", color: "#1F1F2E" }}>
                  {latestExam.name}
                </div>
                <div style={{ fontSize: "11px", color: "#6B7280", marginTop: "2px" }}>
                  Sana: {latestExam.date} • {latestExam.total_participants} nafar o'quvchi
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowAllExamStudents(!showAllExamStudents)}
                style={{
                  background: showAllExamStudents ? "#E4002B" : "#F3E8E9",
                  color: showAllExamStudents ? "#FFFFFF" : "#1F1F2E",
                  border: "none",
                  borderRadius: "8px",
                  padding: "6px 12px",
                  fontSize: "12px",
                  fontWeight: "700",
                  cursor: "pointer"
                }}
              >
                Umumiy ko'rish
              </button>
            </div>
          )}

          {/* Top 4 Podium */}
          {!search.trim() && topFourExam.length > 0 && (
            <PortalPodium
              topStudents={topFourExam}
              title="Imtihon Yetakchilari (1, 2, 3, 4)"
              scoreLabel="To'g'ri javoblar"
              onSelectStudent={(s) => setSelectedStudentId(s.id)}
            />
          )}

          {/* Barcha o'quvchilar ro'yxati (Umumiy ko'rish) */}
          {showAllExamStudents && (
            <div>
              <div class="portal-card-header" style={{ marginTop: "12px" }}>
                <h3 class="portal-card-title">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#E4002B" stroke-width="2">
                    <circle cx="12" cy="12" r="10"></circle>
                    <polyline points="12 6 12 12 16 14"></polyline>
                  </svg>
                  Barcha natijalar ({filteredExamStudents.length})
                </h3>
              </div>

              {filteredExamStudents.length === 0 ? (
                <div style={{ textAlign: "center", padding: "30px 0", color: "#64748B" }}>
                  Natijalar mavjud emas
                </div>
              ) : (
                <div>
                  {filteredExamStudents.map((st) => (
                    <div
                      key={st.id}
                      class="portal-list-item"
                      onClick={() => setSelectedStudentId(st.id)}
                    >
                      <div class="portal-item-left">
                        <div class={`portal-rank-num ${st.rank <= 4 ? "top-rank" : ""}`}>
                          {st.rank}
                        </div>
                        <div>
                          <div class="portal-item-name">
                            {st.first_name} {st.last_name || ""}
                          </div>
                          <div class="portal-item-sub">
                            {st.grade || "Sinf belgilanmagan"}
                          </div>
                        </div>
                      </div>
                      <div class="portal-item-right">
                        <div class="portal-score-pill" style={{ background: "#EFF6FF", color: "#1D4ED8" }}>
                          {st.score} ta to'g'ri
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Selected Student Detail Modal */}
      {selectedStudentId && (
        <PortalStudentDetail
          studentId={selectedStudentId}
          onClose={() => setSelectedStudentId(null)}
        />
      )}
    </div>
  );
}
