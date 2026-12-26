import { useEffect, useState } from "react";
import { Download, Plus, Settings2, Trash2, X, QrCode, FileSpreadsheet } from "lucide-react";

type PortalGroup = { id: string; name: string };
type ChecklistItem = { id: string; content: string; sortOrder: number };
type Checklist = { id: string; name: string; qrToken: string; items: ChecklistItem[] };
type ChecklistGroup = {
  id: string;
  onboarding_group_id: string;
  onboarding_group_name: string;
  name: string;
  cycle: "day" | "week" | "month" | "quarter";
  checklists: Checklist[];
};
type Department = { id: string; name: string };

export default function ChecklistAdmin() {
  const [portalGroups, setPortalGroups] = useState<PortalGroup[]>([]);
  const [groups, setGroups] = useState<ChecklistGroup[]>([]);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [departmentsByGroup, setDepartmentsByGroup] = useState<Record<string, Department[]>>({});
  const [departmentModal, setDepartmentModal] = useState(false);
  const [departmentGroupId, setDepartmentGroupId] = useState("");
  const [editingDepartment, setEditingDepartment] = useState<Department | null>(null);
  const [departmentName, setDepartmentName] = useState("");
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [groupModal, setGroupModal] = useState(false);
  const [editingGroup, setEditingGroup] = useState<ChecklistGroup | null>(null);
  const [groupName, setGroupName] = useState("");
  const [portalGroupId, setPortalGroupId] = useState("");
  const [cycle, setCycle] = useState<ChecklistGroup["cycle"]>("day");
  const [checklistGroupId, setChecklistGroupId] = useState("");
  const [checklistModal, setChecklistModal] = useState(false);
  const [editingChecklist, setEditingChecklist] = useState<Checklist | null>(null);
  const [checklistName, setChecklistName] = useState("");
  const [itemTexts, setItemTexts] = useState<string[]>([""]);
  const [qr, setQr] = useState<{ url: string; dataUrl: string } | null>(null);
  const [filterGroup, setFilterGroup] = useState("");
  const [filterChecklist, setFilterChecklist] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  async function load() {
    setError("");
    try {
      const [portalResponse, checklistResponse, meResponse] = await Promise.all([
        fetch("/api/admin/portal/groups", { credentials: "same-origin", cache: "no-store" }),
        fetch("/api/admin/checklist/groups", { credentials: "same-origin", cache: "no-store" }),
        fetch("/api/admin/auth/me", { credentials: "same-origin", cache: "no-store" }),
      ]);
      const portalData = await portalResponse.json();
      const checklistData = await checklistResponse.json();
      const meData = await meResponse.json();
      if (!portalResponse.ok) throw new Error(portalData.error || "Không thể tải nhóm nhân viên.");
      if (!checklistResponse.ok) throw new Error(checklistData.error || "Không thể tải nhóm checklist.");
      setPortalGroups(portalData.groups);
      setGroups(checklistData.groups);
      setIsSuperAdmin(meResponse.ok && meData.role === "super_admin");
      if (meResponse.ok && meData.role === "super_admin") {
        const departmentEntries = await Promise.all(
          checklistData.groups.map(async (group: ChecklistGroup) => {
            const response = await fetch(`/api/admin/checklist/groups/${group.id}/departments`, { credentials: "same-origin", cache: "no-store" });
            const data = await response.json();
            return [group.id, response.ok ? data.departments as Department[] : []] as const;
          }),
        );
        setDepartmentsByGroup(Object.fromEntries(departmentEntries));
      } else {
        setDepartmentsByGroup({});
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Không thể tải dữ liệu.");
    }
  }

  useEffect(() => { void load(); }, []);

  function openGroup(group?: ChecklistGroup) {
    setEditingGroup(group || null);
    setGroupName(group?.name || "");
    setPortalGroupId(group?.onboarding_group_id || portalGroups[0]?.id || "");
    setCycle(group?.cycle || "day");
    setGroupModal(true);
  }

  async function saveGroup() {
    const method = editingGroup ? "PUT" : "POST";
    const url = editingGroup ? `/api/admin/checklist/groups/${editingGroup.id}` : "/api/admin/checklist/groups";
    try {
      const response = await fetch(url, {
        method,
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: groupName, onboardingGroupId: portalGroupId, cycle }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Không thể lưu nhóm checklist.");
      setGroupModal(false);
      setToast(editingGroup ? "Đã cập nhật nhóm checklist." : "Đã tạo nhóm checklist.");
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Không thể lưu nhóm checklist.");
    }
  }

  async function deleteGroup(group: ChecklistGroup) {
    if (!window.confirm(`Xóa nhóm checklist "${group.name}"?`)) return;
    const response = await fetch(`/api/admin/checklist/groups/${group.id}`, { method: "DELETE", credentials: "same-origin" });
    const data = await response.json();
    if (!response.ok) { setError(data.error || "Không thể xóa nhóm checklist."); return; }
    setToast("Đã xóa nhóm checklist.");
    await load();
  }

  function openChecklist(groupId: string, checklist?: Checklist) {
    setChecklistGroupId(groupId);
    setEditingChecklist(checklist || null);
    setChecklistName(checklist?.name || "");
    setItemTexts(checklist?.items.map(item => item.content) || [""]);
    setChecklistModal(true);
  }

  async function saveChecklist() {
    const url = editingChecklist
      ? `/api/admin/checklists/${editingChecklist.id}`
      : `/api/admin/checklist/groups/${checklistGroupId}/checklists`;
    const response = await fetch(url, {
      method: editingChecklist ? "PUT" : "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: checklistName, items: itemTexts.filter(item => item.trim()) }),
    });
    const data = await response.json();
    if (!response.ok) { setError(data.error || "Không thể lưu checklist."); return; }
    setChecklistModal(false);
    setToast(editingChecklist ? "Đã cập nhật checklist." : "Đã tạo checklist.");
    await load();
  }

  async function deleteChecklist(checklist: Checklist) {
    if (!window.confirm(`Xóa checklist "${checklist.name}"?`)) return;
    const response = await fetch(`/api/admin/checklists/${checklist.id}`, { method: "DELETE", credentials: "same-origin" });
    const data = await response.json();
    if (!response.ok) { setError(data.error || "Không thể xóa checklist."); return; }
    setToast("Đã xóa checklist.");
    await load();
  }

  async function showQr(checklist: Checklist) {
    const response = await fetch(`/api/admin/checklists/${checklist.id}/qr`, { credentials: "same-origin", cache: "no-store" });
    const data = await response.json();
    if (!response.ok) { setError(data.error || "Không thể tạo mã QR."); return; }
    setQr(data);
  }

  function openDepartment(groupId: string, department?: Department) {
    setDepartmentGroupId(groupId);
    setEditingDepartment(department || null);
    setDepartmentName(department?.name || "");
    setDepartmentModal(true);
  }

  async function saveDepartment() {
    const url = editingDepartment
      ? `/api/admin/checklist/departments/${editingDepartment.id}`
      : `/api/admin/checklist/groups/${departmentGroupId}/departments`;
    const response = await fetch(url, {
      method: editingDepartment ? "PUT" : "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: departmentName }),
    });
    const data = await response.json();
    if (!response.ok) { setError(data.error || "Không thể lưu bộ phận."); return; }
    setDepartmentModal(false);
    setToast(editingDepartment ? "Đã cập nhật bộ phận." : "Đã thêm bộ phận.");
    await load();
  }

  async function deleteDepartment(department: Department) {
    if (!window.confirm(`Xóa bộ phận "${department.name}"?`)) return;
    const response = await fetch(`/api/admin/checklist/departments/${department.id}`, { method: "DELETE", credentials: "same-origin" });
    const data = await response.json();
    if (!response.ok) { setError(data.error || "Không thể xóa bộ phận."); return; }
    setToast("Đã xóa bộ phận.");
    await load();
  }

  async function exportReport() {
    const params = new URLSearchParams();
    if (filterGroup) params.set("groupId", filterGroup);
    if (filterChecklist) params.set("checklistId", filterChecklist);
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    const response = await fetch(`/api/admin/checklists/report?${params}`, { credentials: "same-origin" });
    if (!response.ok) {
      const data = await response.json();
      setError(data.error || "Không thể xuất báo cáo.");
      return;
    }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `checklist-report-${new Date().toISOString().slice(0, 10)}.xlsx`;
    link.click();
    URL.revokeObjectURL(url);
  }

  const filteredChecklists = groups.flatMap(group => group.checklists.map(checklist => ({ group, checklist }))).filter(({ group, checklist }) =>
    (!filterGroup || group.id === filterGroup) &&
    (!filterChecklist || checklist.id === filterChecklist),
  );

  return (
    <div className="checklist-admin">
      <div className="page-heading">
        <div><span className="eyebrow">KIỂM TRA & BÁO CÁO</span><h1>Nhóm checklist</h1><p>Quản lý chu kỳ, nội dung, mã QR và kết quả nộp.</p></div>
        <button className="primary-btn" onClick={() => openGroup()}><Plus size={17}/> Thêm nhóm checklist</button>
      </div>
      {error && <p className="checklist-error">{error}</p>}
      {toast && <p className="checklist-toast">{toast}</p>}

      <section className="checklist-admin-toolbar">
        <label>Nhóm<select value={filterGroup} onChange={event => { setFilterGroup(event.target.value); setFilterChecklist(""); }}><option value="">Tất cả</option>{groups.map(group => <option key={group.id} value={group.id}>{group.name}</option>)}</select></label>
        <label>Checklist<select value={filterChecklist} onChange={event => setFilterChecklist(event.target.value)}><option value="">Tất cả</option>{filteredChecklists.map(({ checklist }) => <option key={checklist.id} value={checklist.id}>{checklist.name}</option>)}</select></label>
        <label>Từ ngày<input type="date" value={from} onChange={event => setFrom(event.target.value)}/></label>
        <label>Đến ngày<input type="date" value={to} onChange={event => setTo(event.target.value)}/></label>
        <button className="outline-btn" onClick={() => void exportReport()}><FileSpreadsheet size={16}/> Xuất Excel</button>
      </section>

      <div className="checklist-group-list">
        {groups.map(group => (
          <section className="checklist-admin-group" key={group.id}>
            <header>
              <div><span className="eyebrow">{group.onboarding_group_name}</span><h3>{group.name}</h3><small>Chu kỳ: {group.cycle === "day" ? "Ngày" : group.cycle === "week" ? "Tuần" : group.cycle === "month" ? "Tháng" : "Quý"}</small></div>
              <div className="checklist-group-actions">
                <button className="outline-btn" onClick={() => openChecklist(group.id)}><Plus size={15}/> Thêm checklist</button>
                {isSuperAdmin && <button className="outline-btn" onClick={() => openDepartment(group.id)}><Plus size={15}/> Thêm bộ phận</button>}
                <button className="more-button" title="Sửa nhóm" onClick={() => openGroup(group)}><Settings2 size={16}/></button>
                <button className="more-button" title="Xóa nhóm" onClick={() => void deleteGroup(group)}><Trash2 size={16}/></button>
              </div>
            </header>
            {isSuperAdmin && (
              <div className="checklist-department-list">
                <b>Bộ phận</b>
                {(departmentsByGroup[group.id] || []).map(department => (
                  <span key={department.id}>
                    {department.name}
                    <button title="Sửa bộ phận" onClick={() => openDepartment(group.id, department)}><Settings2 size={13}/></button>
                    <button title="Xóa bộ phận" onClick={() => void deleteDepartment(department)}><Trash2 size={13}/></button>
                  </span>
                ))}
                {!(departmentsByGroup[group.id] || []).length && <small>Chưa có bộ phận</small>}
              </div>
            )}
            {group.checklists.map(checklist => (
              <article className="checklist-admin-row" key={checklist.id}>
                <div><b>{checklist.name}</b><small>{checklist.items.length} mục</small></div>
                <div>
                  <button className="more-button" title="Xem QR" onClick={() => void showQr(checklist)}><QrCode size={16}/></button>
                  <button className="more-button" title="Sửa checklist" onClick={() => openChecklist(group.id, checklist)}><Settings2 size={16}/></button>
                  <button className="more-button" title="Xóa checklist" onClick={() => void deleteChecklist(checklist)}><Trash2 size={16}/></button>
                </div>
              </article>
            ))}
            {!group.checklists.length && <p className="checklist-empty">Chưa có checklist trong nhóm này.</p>}
          </section>
        ))}
        {!groups.length && <p className="checklist-empty">Chưa có nhóm checklist.</p>}
      </div>

      {groupModal && (
        <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setGroupModal(false); }}>
          <div className="modal-card">
            <button className="modal-close" onClick={() => setGroupModal(false)}><X size={18}/></button>
            <h2>{editingGroup ? "Sửa nhóm checklist" : "Tạo nhóm checklist"}</h2>
            <label>Tên nhóm<input value={groupName} onChange={event => setGroupName(event.target.value)} maxLength={160}/></label>
            <label>Nhóm nhân viên<select value={portalGroupId} disabled={!!editingGroup} onChange={event => setPortalGroupId(event.target.value)}>{portalGroups.map(group => <option key={group.id} value={group.id}>{group.name}</option>)}</select></label>
            <label>Chu kỳ<select value={cycle} onChange={event => setCycle(event.target.value as ChecklistGroup["cycle"])}><option value="day">Ngày</option><option value="week">Tuần</option><option value="month">Tháng</option><option value="quarter">Quý</option></select></label>
            <div className="modal-button-row"><button className="outline-btn" onClick={() => setGroupModal(false)}>Hủy</button><button className="primary-btn" onClick={() => void saveGroup()} disabled={!groupName.trim() || !portalGroupId}>Lưu</button></div>
          </div>
        </div>
      )}

      {checklistModal && (
        <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setChecklistModal(false); }}>
          <div className="modal-card checklist-editor-modal">
            <button className="modal-close" onClick={() => setChecklistModal(false)}><X size={18}/></button>
            <h2>{editingChecklist ? "Sửa checklist" : "Tạo checklist"}</h2>
            <label>Tên checklist<input value={checklistName} onChange={event => setChecklistName(event.target.value)} maxLength={240}/></label>
            <div className="checklist-editor-items">
              {itemTexts.map((text, index) => (
                <label key={index}>Mục {index + 1}
                  <div><input value={text} onChange={event => setItemTexts(items => items.map((item, itemIndex) => itemIndex === index ? event.target.value : item))} maxLength={2000}/>
                    <button type="button" className="more-button" onClick={() => setItemTexts(items => items.filter((_, itemIndex) => itemIndex !== index))} disabled={itemTexts.length === 1}><X size={15}/></button>
                  </div>
                </label>
              ))}
            </div>
            <button className="outline-btn" onClick={() => setItemTexts(items => [...items, ""])}><Plus size={15}/> Thêm mục</button>
            <div className="modal-button-row"><button className="outline-btn" onClick={() => setChecklistModal(false)}>Hủy</button><button className="primary-btn" onClick={() => void saveChecklist()} disabled={!checklistName.trim() || itemTexts.every(item => !item.trim())}>Lưu checklist</button></div>
          </div>
        </div>
      )}

      {departmentModal && (
        <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setDepartmentModal(false); }}>
          <div className="modal-card">
            <button className="modal-close" onClick={() => setDepartmentModal(false)}><X size={18}/></button>
            <h2>{editingDepartment ? "Sửa bộ phận" : "Thêm bộ phận"}</h2>
            <label>Tên bộ phận<input value={departmentName} onChange={event => setDepartmentName(event.target.value)} maxLength={160} placeholder="Ví dụ: Vận hành"/></label>
            <div className="modal-button-row"><button className="outline-btn" onClick={() => setDepartmentModal(false)}>Hủy</button><button className="primary-btn" onClick={() => void saveDepartment()} disabled={!departmentName.trim()}>Lưu bộ phận</button></div>
          </div>
        </div>
      )}

      {qr && (
        <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setQr(null); }}>
          <div className="modal-card">
            <button className="modal-close" onClick={() => setQr(null)}><X size={18}/></button>
            <h2>Mã QR checklist</h2>
            <img className="checklist-qr" src={qr.dataUrl} alt="QR checklist"/>
            <p className="checklist-qr-url">{qr.url}</p>
            <a className="download-qr" href={qr.dataUrl} download="checklist-qr.png"><Download size={16}/> Tải mã QR PNG</a>
          </div>
        </div>
      )}
    </div>
  );
}
