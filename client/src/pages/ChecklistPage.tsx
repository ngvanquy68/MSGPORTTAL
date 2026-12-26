import { useEffect, useState } from "react";
import { Check, X } from "lucide-react";

type Answer = "yes" | "no" | "";
type ChecklistItem = { id: string; content: string; sort_order: number };
type ChecklistData = {
  checklist: { id: string; name: string; cycle: "day" | "week" | "month" | "quarter" };
  items: ChecklistItem[];
  departments: { id: string; name: string }[];
  cycle: { key: string; label: string };
};

export default function ChecklistPage() {
  const token = window.location.pathname.split("/")[2] || "";
  const [data, setData] = useState<ChecklistData | null>(null);
  const [name, setName] = useState("");
  const [department, setDepartment] = useState("");
  const [answers, setAnswers] = useState<Record<string, { answer: Answer; reason: string }>>({});
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    void fetch(`/api/checklist/${encodeURIComponent(token)}`, { cache: "no-store" })
      .then(async response => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Không thể tải checklist.");
        if (active) setData(result);
      })
      .catch(reason => {
        if (active) setError(reason instanceof Error ? reason.message : "Không thể tải checklist.");
      });
    return () => { active = false; };
  }, [token]);

  const complete = Boolean(
    data &&
    name.trim() &&
    department.trim() &&
    data.items.every(item => {
      const answer = answers[item.id];
      return answer?.answer === "yes" || (answer?.answer === "no" && answer.reason.trim());
    }),
  );

  async function submit() {
    if (!data || !complete || submitting) return;
    setSubmitting(true);
    setError("");
    try {
      const response = await fetch(`/api/checklist/${encodeURIComponent(token)}/submit`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          departmentId: department,
          answers: data.items.map(item => ({
            itemId: item.id,
            answer: answers[item.id]?.answer,
            reason: answers[item.id]?.reason || "",
          })),
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Không thể nộp checklist.");
      setSuccess(true);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Không thể nộp checklist.");
    } finally {
      setSubmitting(false);
    }
  }

  if (error && !data) {
    return <main className="checklist-page"><section className="checklist-card"><h1>Không thể mở checklist</h1><p>{error}</p></section></main>;
  }
  if (!data) return <main className="checklist-page"><section className="checklist-card"><p>Đang tải checklist...</p></section></main>;
  if (success) {
    return (
      <main className="checklist-page">
        <section className="checklist-card checklist-success">
          <span className="checklist-success-icon"><Check size={28}/></span>
          <h1>Đã nộp thành công</h1>
          <p>{data.checklist.name}</p>
          <small>{data.cycle.label}</small>
        </section>
      </main>
    );
  }

  return (
    <main className="checklist-page">
      <section className="checklist-card">
        <span className="eyebrow">CHECKLIST · {data.cycle.label}</span>
        <h1>{data.checklist.name}</h1>
        <div className="checklist-person-grid">
          <label>Họ và tên<input value={name} onChange={event => setName(event.target.value)} placeholder="Nhập họ tên" maxLength={160}/></label>
          <label>Bộ phận
            <select value={department} onChange={event => setDepartment(event.target.value)}>
              <option value="">Chọn bộ phận</option>
              {data.departments.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>
        </div>
        <div className="checklist-items">
          {data.items.map((item, index) => {
            const answer = answers[item.id]?.answer || "";
            const reason = answers[item.id]?.reason || "";
            return (
              <article className="checklist-item" key={item.id}>
                <div className="checklist-item-heading"><span>{index + 1}</span><p>{item.content}</p></div>
                <div className="checklist-answer-row">
                  <button
                    type="button"
                    className={answer === "yes" ? "yes selected" : "yes"}
                    onClick={() => setAnswers(current => ({ ...current, [item.id]: { answer: "yes", reason: "" } }))}
                  ><Check size={17}/> Yes</button>
                  <button
                    type="button"
                    className={answer === "no" ? "no selected" : "no"}
                    onClick={() => setAnswers(current => ({ ...current, [item.id]: { answer: "no", reason } }))}
                  ><X size={17}/> No</button>
                </div>
                {answer === "no" && (
                  <label className="checklist-reason">Lý do bắt buộc
                    <textarea value={reason} onChange={event => setAnswers(current => ({ ...current, [item.id]: { answer: "no", reason: event.target.value } }))} rows={2} placeholder="Nhập lý do"/>
                  </label>
                )}
              </article>
            );
          })}
        </div>
        {error && <p className="checklist-error">{error}</p>}
        <button className="checklist-submit" type="button" disabled={!complete || submitting} onClick={() => void submit()}>
          {submitting ? "Đang nộp..." : "Nộp"}
        </button>
      </section>
    </main>
  );
}
