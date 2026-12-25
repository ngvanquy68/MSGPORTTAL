import { useEffect, useRef, useState } from "react";
import {
  ArrowDown, ArrowLeft, ArrowRight, ArrowUp, BadgeCheck, Bell, BookOpen,
  BriefcaseBusiness, Building2, Check, ChevronDown, ChevronRight, CircleHelp,
  CloudUpload, ClipboardCheck, Download, Eye, FileImage, FileText, Filter,
  FolderOpen, KeyRound, LayoutDashboard, LockKeyhole,
  LogOut, MessagesSquare, MoreHorizontal, Plus, QrCode, Search, Settings2, ShieldCheck,
  ShieldHalf, Sparkles, Users, X,
} from "lucide-react";
import ChecklistAdmin from "@/components/ChecklistAdmin";

type Kind = "text" | "pdf" | "image";
type ContentItem = { id: string; title: string; kind: Kind; desc: string; body?: string; src?: string; updated: string };
type Group = { id: string; name: string; slug: string; people: number; tone: string; items: ContentItem[] };
type Account = { id?: string; name: string; email: string; role: string; groups: string[]; isActive?: boolean; hasPassword?: boolean };
type ChatMessage = { id: string; conversationId?: string; group: string; sender: "visitor" | "admin"; text: string; time: string };
type DashboardMetrics = { groupCount: number; contentCount: number; viewCount: number };

const startingGroups: Group[] = [
  { id: "g1", name: "Khối Văn phòng", slug: "van-phong", people: 24, tone: "mint", items: [
    { id: "i1", title: "Lời chào từ Mở Lối", kind: "text", desc: "Bắt đầu từ đây", updated: "Vừa cập nhật", body: "Chào mừng bạn đến với Mở Lối!\n\nNgày đầu tiên có thể có nhiều điều mới. Hãy dành thời gian làm quen với mọi người và không gian làm việc. Bạn không cần nhớ tất cả ngay hôm nay — đội ngũ luôn sẵn sàng đồng hành.\n\nTrong tuần đầu, bạn sẽ gặp quản lý trực tiếp, hoàn thành các bước thiết lập tài khoản và cùng đội ngũ trao đổi về mục tiêu của mình." },
    { id: "i2", title: "Cẩm nang nhân viên", kind: "pdf", desc: "Quy định & chính sách", updated: "Hôm qua", src: "https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf" },
    { id: "i3", title: "Lịch trình ngày đầu", kind: "text", desc: "8:45 — 17:00", updated: "02/12/2026", body: "08:45  ·  Chào đón & nhận thẻ nhân viên\n09:30  ·  Tham quan văn phòng\n10:15  ·  Thiết lập thiết bị và tài khoản\n13:30  ·  Gặp gỡ đội ngũ\n15:00  ·  Trao đổi cùng quản lý\n16:30  ·  Tổng kết ngày đầu" },
    { id: "i4", title: "Không gian làm việc", kind: "image", desc: "Sơ đồ văn phòng", updated: "01/12/2026", src: "https://images.unsplash.com/photo-1497366754035-f200968a6e72?auto=format&fit=crop&w=1000&q=80" },
  ]},
  { id: "g2", name: "Vận hành & Kỹ thuật", slug: "van-hanh-ky-thuat", people: 18, tone: "blue", items: [
    { id: "i5", title: "Chào mừng đến đội ngũ", kind: "text", desc: "Bắt đầu ca làm việc", updated: "Vừa cập nhật", body: "Chào mừng bạn gia nhập đội ngũ Vận hành & Kỹ thuật. An toàn, phối hợp và giao tiếp rõ ràng luôn là ưu tiên hàng đầu.\n\nTrước khi bắt đầu công việc, hãy hoàn thành hướng dẫn an toàn, xác nhận trang bị bảo hộ và làm quen với người hướng dẫn ca của bạn." },
    { id: "i6", title: "Quy trình an toàn", kind: "pdf", desc: "Hướng dẫn tại hiện trường", updated: "30/11/2026", src: "https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf" },
    { id: "i7", title: "Sơ đồ khu vực", kind: "image", desc: "Khu vực vận hành", updated: "28/11/2026", src: "https://images.unsplash.com/photo-1581091226825-a6a2a5aee158?auto=format&fit=crop&w=1000&q=80" },
  ]},
  { id: "g3", name: "Thực tập sinh", slug: "thuc-tap-sinh", people: 12, tone: "lavender", items: [
    { id: "i8", title: "Hành trình thực tập", kind: "text", desc: "Cùng phát triển mỗi ngày", updated: "Vừa cập nhật", body: "Chào mừng bạn đến với chương trình thực tập. Đây là cơ hội để học hỏi, thử sức và tạo ra những đóng góp có ý nghĩa.\n\nHãy chủ động đặt câu hỏi, ghi lại những điều mới và trao đổi thường xuyên với người hướng dẫn. Mọi câu hỏi đều được chào đón." },
    { id: "i9", title: "Checklist tuần đầu", kind: "pdf", desc: "Những điều cần hoàn thành", updated: "01/12/2026", src: "https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf" },
  ]},
];
const colorMeta: Record<string, { soft: string; ink: string; mark: string }> = {
  mint: { soft: "#eaf5ee", ink: "#386b50", mark: "#78b58d" },
  blue: { soft: "#eaf0f7", ink: "#496780", mark: "#7796b1" },
  lavender: { soft: "#f1edf7", ink: "#715f8b", mark: "#a28cbd" },
};
function loadGroups(): Group[] {
  try { const raw = localStorage.getItem("moloi_groups_v1"); return raw ? JSON.parse(raw) : startingGroups; } catch { return startingGroups; }
}
function iconFor(kind: Kind) { return kind === "pdf" ? FileText : kind === "image" ? FileImage : BookOpen; }
function kindName(kind: Kind) { return kind === "pdf" ? "PDF" : kind === "image" ? "Hình ảnh" : "Hướng dẫn"; }

export default function Home({ initialAdmin }: { initialAdmin?: Account } = {}) {
  const [groups, setGroups] = useState<Group[]>(loadGroups);
  const [accounts, setAccounts] = useState<Account[]>(initialAdmin ? [initialAdmin] : []);
  const [portalDataReady, setPortalDataReady] = useState(false);
  const [dashboardMetrics, setDashboardMetrics] = useState<DashboardMetrics | null>(null);
  const [today, setToday] = useState(() => new Date());
  const [hadLegacyGroups] = useState(() => localStorage.getItem("moloi_groups_v1") !== null);
  const [activeGroupId, setActiveGroupId] = useState("g1");
  const screen: "admin" | "viewer" = window.location.pathname.startsWith("/g/") || window.location.pathname === "/" ? "viewer" : "admin";
  const viewerSlug = window.location.pathname.split("/")[2] || "van-phong";
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [pdfPage, setPdfPage] = useState(1);
  const viewerContentRef = useRef<HTMLDivElement>(null);
  const [modal, setModal] = useState<"group" | "item" | "qr" | "access" | null>(null);
  const [accountEditing, setAccountEditing] = useState<Account | null>(null);
  const [accountName, setAccountName] = useState("");
  const [accountEmail, setAccountEmail] = useState("");
  const [accountRole, setAccountRole] = useState("Phụ trách nhóm");
  const [accountGroups, setAccountGroups] = useState<string[]>([]);
  const [passwordAccount, setPasswordAccount] = useState<Account | null>(null);
  const [newAccountPassword, setNewAccountPassword] = useState("");
  const [confirmAccountPassword, setConfirmAccountPassword] = useState("");
  const [chatOpen, setChatOpen] = useState(false);
  const [chatDraft, setChatDraft] = useState("");
  const [chatGroup, setChatGroup] = useState("Khối Văn phòng");
  const [chatConversationId, setChatConversationId] = useState<string | null>(null);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [visitorChatSessionId] = useState(() =>
    window.crypto?.randomUUID
      ? window.crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`
  );
  const [editingItem, setEditingItem] = useState<ContentItem | null>(null);
  const [itemTitle, setItemTitle] = useState("");
  const [itemDesc, setItemDesc] = useState("");
  const [itemKind, setItemKind] = useState<Kind>("text");
  const [itemBody, setItemBody] = useState("");
  const [selectedItemFile, setSelectedItemFile] = useState<File | null>(null);
  const [uploadingItemFile, setUploadingItemFile] = useState(false);
  const [groupName, setGroupName] = useState("");
  const [groupEditingId, setGroupEditingId] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [toast, setToast] = useState("");
  const [activeTab, setActiveTab] = useState(initialAdmin?.role === "Quản trị checklist" ? "Nhóm checklist" : "Tổng quan");
  const [admin] = useState<Account | null>(initialAdmin ?? null);

  useEffect(() => { localStorage.setItem("moloi_groups_v1", JSON.stringify(groups)); }, [groups]);
  useEffect(() => {
    const timer = window.setInterval(() => setToday(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    let active = true;
    async function loadPortalData() {
      try {
        const groupUrl = initialAdmin ? "/api/admin/portal/groups" : "/api/portal/groups";
        const groupResponse = await fetch(groupUrl, { credentials: "same-origin" });
        const groupData = await groupResponse.json();
        if (!groupResponse.ok) throw new Error(groupData.error || "Không thể tải dữ liệu nhóm từ Supabase.");

        let nextGroups: Group[] = groupData.groups;
        if (initialAdmin && hadLegacyGroups && localStorage.getItem("moloi_supabase_import_v1") !== "done") {
          const localGroups = JSON.parse(localStorage.getItem("moloi_groups_v1") || "[]");
          const localChatMessages = JSON.parse(localStorage.getItem("moloi_demo_chat_v1") || "[]");
          const importResponse = await fetch("/api/admin/portal/import-local", {
            method: "POST",
            credentials: "same-origin",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ groups: localGroups, chatMessages: localChatMessages }),
          });
          const importData = await importResponse.json();
          if (!importResponse.ok) throw new Error(importData.error || "Không thể nhập dữ liệu cũ vào Supabase.");
          nextGroups = importData.groups;
          setChatMessages(importData.chatMessages || []);
          localStorage.setItem("moloi_supabase_import_v1", "done");
        }
        if (!active) return;
        setGroups(nextGroups);
        setPortalDataReady(true);

        if (initialAdmin?.role === "Super Admin") {
          const accountsResponse = await fetch("/api/admin/accounts", { credentials: "same-origin" });
          const accountsData = await accountsResponse.json();
          if (!accountsResponse.ok) throw new Error(accountsData.error || "Không thể tải tài khoản quản trị.");
          if (active) setAccounts(accountsData.accounts);
        } else if (initialAdmin) {
          setAccounts([initialAdmin]);
        }

        if (initialAdmin) {
          const chatResponse = await fetch("/api/admin/chat/messages", { credentials: "same-origin" });
          const chatData = await chatResponse.json();
          if (!chatResponse.ok) throw new Error(chatData.error || "Không thể tải tin nhắn.");
          if (active) setChatMessages(chatData.messages);
        }
      } catch (error) {
        if (active) setToast(error instanceof Error ? error.message : "Không thể tải dữ liệu từ Supabase.");
      }
    }
    void loadPortalData();
    return () => { active = false; };
  }, [initialAdmin, hadLegacyGroups]);
  useEffect(() => {
    if (!initialAdmin || !portalDataReady) return;
    let active = true;
    const refresh = async () => {
      try {
        const response = await fetch("/api/admin/portal/metrics", {
          credentials: "same-origin",
          cache: "no-store",
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Không thể tải số liệu tổng quan.");
        if (active) setDashboardMetrics(data.metrics);
      } catch (error) {
        if (active) setToast(error instanceof Error ? error.message : "Không thể tải số liệu tổng quan.");
      }
    };
    void refresh();
    const timer = window.setInterval(() => { void refresh(); }, 30_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [initialAdmin, portalDataReady]);
  useEffect(() => {
    if (!initialAdmin || !portalDataReady) return;
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch("/api/admin/portal/groups", {
          method: "PUT",
          credentials: "same-origin",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ groups }),
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Không thể lưu dữ liệu lên Supabase.");
      } catch (error) {
        setToast(error instanceof Error ? error.message : "Không thể lưu dữ liệu lên Supabase.");
      }
    }, 500);
    return () => window.clearTimeout(timer);
  }, [groups, initialAdmin, portalDataReady]);
  useEffect(() => {
    if (!chatOpen || initialAdmin) return;
    let active = true;
    const refresh = async () => {
      try {
        const response = await fetch(`/api/portal/chat/messages?group=${encodeURIComponent(viewerSlug)}&session=${encodeURIComponent(visitorChatSessionId)}`, {
          credentials: "same-origin",
          cache: "no-store",
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Không thể tải tin nhắn.");
        if (active) setChatMessages(data.messages);
      } catch (error) {
        if (active) setToast(error instanceof Error ? error.message : "Không thể tải tin nhắn.");
      }
    };
    void refresh();
    const timer = window.setInterval(() => { void refresh(); }, 3_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [chatOpen, initialAdmin, viewerSlug, visitorChatSessionId]);
  useEffect(() => {
    if (!initialAdmin || activeTab !== "Tin nhắn") return;
    const refresh = async () => {
      try {
        const response = await fetch("/api/admin/chat/messages", { credentials: "same-origin" });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Không thể tải tin nhắn.");
        setChatMessages(data.messages);
        setChatConversationId(current => current || data.messages[data.messages.length - 1]?.conversationId || null);
      } catch (error) {
        setToast(error instanceof Error ? error.message : "Không thể tải tin nhắn.");
      }
    };
    void refresh();
    const timer = window.setInterval(() => { void refresh(); }, 10_000);
    return () => window.clearInterval(timer);
  }, [initialAdmin, activeTab]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (screen === "viewer" && (e.ctrlKey || e.metaKey) && ["s", "p", "c"].includes(e.key.toLowerCase())) e.preventDefault();
    };
    window.addEventListener("keydown", key); return () => window.removeEventListener("keydown", key);
  }, [screen]);
  useEffect(() => { if (toast) { const t = setTimeout(() => setToast(""), 2800); return () => clearTimeout(t); } }, [toast]);
  useEffect(() => { viewerContentRef.current?.scrollTo({ top: 0 }); }, [selectedItemId]);

  const activeGroup = groups.find(g => g.id === activeGroupId) || groups[0];
  const viewerGroup = groups.find(g => g.slug === viewerSlug) || groups[0];
  const selectedItem = viewerGroup.items.find(i => i.id === selectedItemId) || null;
  const filteredGroups = groups.filter(g => g.name.toLowerCase().includes(searchTerm.toLowerCase()));
  const chatThreads = chatMessages.reduce<Array<{ id: string; name: string; lastMessageIndex: number }>>((threads, message, index) => {
    const id = message.conversationId || `group:${message.group}`;
    const thread = threads.find(item => item.id === id);
    if (thread) thread.lastMessageIndex = index;
    else threads.push({ id, name: message.group, lastMessageIndex: index });
    return threads;
  }, []).sort((a, b) => b.lastMessageIndex - a.lastMessageIndex);
  const qrUrl = `${window.location.origin}/g/${activeGroup?.slug || "van-phong"}`;
  const qrImage = (url: string, size = 180) => `https://api.qrserver.com/v1/create-qr-code/?size=${size}x${size}&margin=10&data=${encodeURIComponent(url)}`;
  const currentDateLabel = today.toLocaleDateString("vi-VN", {
    weekday: "long", day: "2-digit", month: "long", year: "numeric",
  }).toLocaleUpperCase("vi-VN");
  const currentDay = today.toLocaleDateString("vi-VN", { day: "2-digit" });
  const currentMonthYear = `Tháng ${today.getMonth() + 1}, ${today.getFullYear()}`;

  function goAdmin() { window.location.assign("/admin"); }
  async function saveItem() {
    if (!itemTitle.trim()) { setToast("Vui lòng nhập tên nội dung."); return; }
    if (itemKind !== "text" && !selectedItemFile && !(editingItem?.kind === itemKind && editingItem.src)) {
      setToast("Vui lòng chọn tệp PDF hoặc hình ảnh cần tải lên.");
      return;
    }

    setUploadingItemFile(true);
    try {
      let src = editingItem?.kind === itemKind ? editingItem.src : undefined;
      if (itemKind !== "text" && selectedItemFile) {
        const extension = selectedItemFile.name.toLowerCase().split(".").pop() || "";
        const fallbackTypes: Record<string, string> = {
          pdf: "application/pdf",
          jpg: "image/jpeg",
          jpeg: "image/jpeg",
          png: "image/png",
          gif: "image/gif",
          webp: "image/webp",
        };
        const declaredType = selectedItemFile.type.toLowerCase();
        const supportedTypes = ["application/pdf", "image/jpeg", "image/png", "image/gif", "image/webp"];
        const contentType = supportedTypes.includes(declaredType)
          ? declaredType
          : fallbackTypes[extension] || declaredType;
        const response = await fetch(
          `/api/admin/portal/groups/${encodeURIComponent(activeGroup.id)}/files/${itemKind}`,
          {
            method: "POST",
            credentials: "same-origin",
            headers: { "content-type": contentType },
            body: selectedItemFile,
          },
        );
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Không thể tải tệp lên Supabase Storage.");
        src = result.src;
      }

      const item: ContentItem = {
        id: editingItem?.id || `i${Date.now()}`,
        title: itemTitle.trim(),
        kind: itemKind,
        desc: itemDesc.trim() || kindName(itemKind),
        updated: "Vừa cập nhật",
        ...(itemKind === "text" ? { body: itemBody || "Nội dung đang được cập nhật." } : {}),
        ...(src ? { src } : {}),
      };
      setGroups(gs => gs.map(g => g.id !== activeGroup.id ? g : { ...g, items: editingItem ? g.items.map(old => old.id === editingItem.id ? item : old) : [...g.items, item] }));
      setModal(null);
      setToast(editingItem ? "Đã cập nhật nội dung." : "Đã thêm nội dung.");
    } catch (error) {
      setToast(error instanceof Error ? error.message : "Không thể lưu nội dung.");
    } finally {
      setUploadingItemFile(false);
    }
  }
  function openItemEditor(item?: ContentItem) { setEditingItem(item || null); setItemTitle(item?.title || ""); setItemDesc(item?.desc || ""); setItemKind(item?.kind || "text"); setItemBody(item?.body || ""); setSelectedItemFile(null); setModal("item"); }
  function moveItem(index: number, direction: -1 | 1) { const arr = [...activeGroup.items], to = index + direction; if (to < 0 || to >= arr.length) return; [arr[index], arr[to]] = [arr[to], arr[index]]; setGroups(gs => gs.map(g => g.id === activeGroup.id ? { ...g, items: arr } : g)); }
  function deleteItem(id: string) { setGroups(gs => gs.map(g => g.id === activeGroup.id ? { ...g, items: g.items.filter(i => i.id !== id) } : g)); setToast("Đã xóa mục nội dung."); }
  function openGroupEditor(group?: Group) {
    setGroupEditingId(group?.id ?? null);
    if (group) setActiveGroupId(group.id);
    setGroupName(group?.name ?? "");
    setModal("group");
  }
  function createGroup() { if (!groupName.trim()) return; const name = groupName.trim(); const slug = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/đ/g, "d").replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, ""); const g = { id: `g${Date.now()}`, name, slug, people: 0, tone: ["mint", "blue", "lavender"][groups.length % 3], items: [] as ContentItem[] }; setGroups(gs => [...gs, g]); setActiveGroupId(g.id); setGroupName(""); setGroupEditingId(null); setModal(null); setToast("Đã tạo nhóm mới."); }
  function renameGroup() {
    const name = groupName.trim();
    if (!name || !groupEditingId) return;
    const slug = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/đ/g, "d").replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
    setGroups(gs => gs.map(g => g.id === groupEditingId ? { ...g, name, slug } : g));
    setGroupEditingId(null);
    setModal(null);
    setToast("Đã cập nhật tên nhóm.");
  }
  async function deleteGroup(group: Group) {
    if (groups.length <= 1) {
      setToast("Cần giữ lại ít nhất một nhóm tài liệu.");
      return;
    }
    if (!window.confirm(`Xóa nhóm "${group.name}"? Tài liệu, tin nhắn và phân quyền liên quan sẽ bị xóa. Thao tác này không thể hoàn tác.`)) return;
    try {
      const response = await fetch(`/api/admin/portal/groups/${encodeURIComponent(group.id)}`, {
        method: "DELETE",
        credentials: "same-origin",
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Không thể xóa nhóm.");
      const remainingGroups = groups.filter(item => item.id !== group.id);
      setGroups(remainingGroups);
      if (activeGroupId === group.id) setActiveGroupId(remainingGroups[0].id);
      setToast("Đã xóa nhóm tài liệu.");
    } catch (error) {
      setToast(error instanceof Error ? error.message : "Không thể xóa nhóm.");
    }
  }
  async function logout() {
    try {
      const response = await fetch("/api/admin/auth/logout", { method: "POST", credentials: "same-origin" });
      if (!response.ok) {
        setToast("Không thể đăng xuất. Hãy thử lại.");
        return;
      }
      window.location.replace("/login");
    } catch {
      setToast("Không thể kết nối máy chủ để đăng xuất.");
    }
  }
  function openAccountEditor(account?: Account) { setAccountEditing(account || null); setAccountName(account?.name || ""); setAccountEmail(account?.email || ""); setAccountRole(account?.role || "Phụ trách nhóm"); setAccountGroups(account?.groups.filter(g => g !== "Tất cả nhóm") || (groups[0] ? [groups[0].name] : [])); setModal("access"); }
  async function saveAccount() {
    if (!accountName.trim() || !accountEmail.includes("@")) { setToast("Vui lòng kiểm tra họ tên và email."); return; }
    const body = { name: accountName.trim(), email: accountEmail.trim().toLowerCase(), role: accountRole, groups: accountRole === "Super Admin" ? [] : accountGroups };
    try {
      const response = await fetch(accountEditing ? `/api/admin/accounts/${accountEditing.id}` : "/api/admin/accounts", {
        method: accountEditing ? "PUT" : "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Không thể lưu tài khoản quản trị.");
      setAccounts(data.accounts);
      setModal(null);
      setToast(accountEditing ? "Đã cập nhật tài khoản trên Supabase." : "Đã tạo hồ sơ. Hãy dùng nút Reset mật khẩu để đặt mật khẩu và kích hoạt tài khoản.");
    } catch (error) {
      setToast(error instanceof Error ? error.message : "Không thể lưu tài khoản quản trị.");
    }
  }
  async function deleteAccount(account: Account) {
    if (!account.id || account.email === admin?.email) { setToast("Không thể vô hiệu hóa tài khoản đang đăng nhập."); return; }
    try {
      const response = await fetch(`/api/admin/accounts/${account.id}`, { method: "DELETE", credentials: "same-origin" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Không thể vô hiệu hóa tài khoản.");
      setAccounts(data.accounts);
      setToast("Đã vô hiệu hóa tài khoản trên Supabase.");
    } catch (error) {
      setToast(error instanceof Error ? error.message : "Không thể vô hiệu hóa tài khoản.");
    }
  }
  function resetAccountPassword(account: Account) {
    if (!account.id) {
      setToast("Không tìm thấy mã tài khoản.");
      return;
    }
    setPasswordAccount(account);
    setNewAccountPassword("");
    setConfirmAccountPassword("");
  }
  function closePasswordReset() {
    setPasswordAccount(null);
    setNewAccountPassword("");
    setConfirmAccountPassword("");
  }
  async function saveAccountPassword() {
    const account = passwordAccount;
    if (!account?.id) return;
    if (newAccountPassword.length < 12 || newAccountPassword.length > 1024) {
      setToast("Mật khẩu phải có từ 12 đến 1024 ký tự.");
      return;
    }
    if (newAccountPassword !== confirmAccountPassword) {
      setToast("Mật khẩu xác nhận không khớp.");
      return;
    }
    try {
      const response = await fetch(`/api/admin/accounts/${account.id}/reset-password`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ password: newAccountPassword }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Không thể đặt lại mật khẩu.");
      setAccounts(current => current.map(item => item.id === account.id
        ? { ...item, hasPassword: true, isActive: true }
        : item));
      closePasswordReset();
      if (account.id === admin?.id) {
        window.location.assign("/admin");
        return;
      }
      setToast("Đã đặt lại mật khẩu. Các phiên đăng nhập cũ đã bị đăng xuất.");
    } catch (error) {
      setToast(error instanceof Error ? error.message : "Không thể đặt lại mật khẩu.");
    }
  }
  async function sendChat(sender: "visitor" | "admin") {
    const text = chatDraft.trim();
    if (!text) return;
    const group = sender === "visitor" ? viewerGroup : groups.find(item => item.name === chatGroup);
    if (!group) { setToast("Không tìm thấy nhóm chat."); return; }
    try {
      const response = await fetch(sender === "visitor" ? "/api/portal/chat/messages" : "/api/admin/chat/messages", {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          groupSlug: group.slug,
          text,
          ...(sender === "visitor"
            ? { visitorSessionId: visitorChatSessionId }
            : { conversationId: chatConversationId }),
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Không thể gửi tin nhắn.");
      setChatMessages(messages => [...messages, data]);
      setChatDraft("");
    } catch (error) {
      setToast(error instanceof Error ? error.message : "Không thể gửi tin nhắn.");
    }
  }

  async function openViewerItem(item: ContentItem) {
    setSelectedItemId(item.id);
    setPdfPage(1);
    try {
      const response = await fetch("/api/portal/content/view", {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ groupSlug: viewerGroup.slug, itemId: item.id }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Không thể ghi nhận lượt xem tài liệu.");
    } catch (error) {
      setToast(error instanceof Error ? error.message : "Không thể ghi nhận lượt xem tài liệu.");
    }
  }

  const ViewerContent = ({ item }: { item: ContentItem }) => <div className="viewer-detail">
    <button className="back-link" onClick={() => setSelectedItemId(null)}><ArrowLeft size={16}/> Tất cả tài liệu</button>
    <span className="eyebrow">{kindName(item.kind)} · {item.updated}</span><h2>{item.title}</h2><p className="detail-desc">{item.desc}</p>
    {item.kind === "text" ? <div className="article-copy no-copy" onContextMenu={e => e.preventDefault()} onCopy={e => e.preventDefault()}>{item.body?.split("\n").map((p, i) => p ? <p key={i}>{p}</p> : <br key={i}/>)}</div> : item.kind === "image" ? <img className="viewer-image no-drag" draggable={false} onContextMenu={e => e.preventDefault()} src={item.src} alt={item.title}/> : <div className="pdf-frame"><div className="pdf-label"><FileText size={18}/> {item.title}<span>Chế độ xem an toàn</span></div><div className="pdf-controls"><button type="button" aria-label="Trang trước" disabled={pdfPage <= 1} onClick={() => setPdfPage(page => Math.max(1, page - 1))}><ArrowLeft size={15}/></button><span>Trang {pdfPage}</span><button type="button" aria-label="Trang tiếp theo" onClick={() => setPdfPage(page => page + 1)}><ArrowRight size={15}/></button><small>Cuộn để xem đủ{item.src && <> · <a href={item.src} target="_blank" rel="noreferrer">Mở ngoài</a></>}</small></div><iframe key={pdfPage} title={`${item.title} - trang ${pdfPage}`} src={`${item.src}#page=${pdfPage}&toolbar=0&navpanes=0&scrollbar=1`} onContextMenu={e => e.preventDefault()} /></div>}
    <div className="viewer-note"><ShieldHalf size={17}/><span>Nội dung này chỉ dành cho thành viên MSG Cần Thơ. Vui lòng không chia sẻ ra ngoài.</span></div>
  </div>;

  if (screen === "viewer") return <div className="viewer-stage"><div className="preview-hint"><div><span className="live-dot"/> <b>TRÌNH XEM NHÂN VIÊN</b><span className="hint-divider"/>Giao diện xem trước · khung điện thoại</div><button onClick={goAdmin}><LayoutDashboard size={15}/> Mở quản trị mẫu</button></div>
    <div className="phone-shell"><div className="phone-top"><span>9:41</span><span className="phone-island"/><span>●●● ▰</span></div><div className="phone-content" ref={viewerContentRef}><header className="viewer-header"><div className="viewer-brand"><div className="brand-icon"><QrCode size={19}/></div><div><strong>Hội nhập MSG</strong><small>MSG Cần Thơ Portal</small></div></div><img className="viewer-logo" src="/jci-logo-bv-mat-sai-gon.png" alt="Tập đoàn Y khoa Sài Gòn" /></header>
      {!selectedItem ? <><div className="welcome-card"><span className="welcome-overline"><Sparkles size={13}/> HÀNH TRÌNH CỦA BẠN BẮT ĐẦU</span><h1>Chào mừng<br/>đến với <em>MSG Cần Thơ</em></h1><p>Một vài điều hữu ích để ngày đầu tiên của bạn thật nhẹ nhàng.</p><div className="group-chip"><span className="group-avatar">{viewerGroup.name.slice(0,1)}</span><span><small>NHÓM CỦA BẠN</small><b>{viewerGroup.name}</b></span><BadgeCheck size={17}/></div></div>
        <section className="viewer-section"><div className="section-title"><div><span className="eyebrow">BẮT ĐẦU TỪ ĐÂY</span><h2>Tài liệu của bạn <span className="count-chip">{viewerGroup.items.length}</span></h2></div><button className="subtle-icon"><MoreHorizontal size={19}/></button></div><div className="viewer-list">{viewerGroup.items.map(item => { const Icon = iconFor(item.kind); return <button key={item.id} className="resource-row" onClick={() => void openViewerItem(item)}><span className={`resource-icon ${item.kind}`}><Icon size={20}/></span><span className="resource-meta"><b>{item.title}</b><small>{item.desc}</small></span><span className="resource-arrow"><ChevronRight size={17}/></span></button>; })}</div><p className="viewer-footer-note"><ShieldCheck size={15}/>Tài liệu được cập nhật bởi đội ngũ nhân sự MSG</p></section>
        </> : <ViewerContent item={selectedItem}/>}
    </div>
    {chatOpen && <section className="chat-widget"><header className="chat-widget-head"><span className="chat-admin-avatar"><Users size={16}/><i/></span><span><b>Đội ngũ MSG Cần Thơ</b><small><i/> Đang hỗ trợ</small></span><button onClick={()=>setChatOpen(false)} aria-label="Đóng chat"><X size={17}/></button></header><div className="chat-widget-messages"><div className="chat-welcome">Xin chào! Bạn cần hỗ trợ điều gì trong ngày đầu tiên?</div>{chatMessages.filter(m=>m.group===viewerGroup.name).map(m=><div key={m.id} className={`chat-bubble ${m.sender}`}><span>{m.text}</span><small>{m.time}</small></div>)}</div><form className="chat-compose" onSubmit={e=>{e.preventDefault();sendChat("visitor")}}><input value={chatDraft} onChange={e=>setChatDraft(e.target.value)} placeholder="Nhập tin nhắn..."/><button type="submit" aria-label="Gửi tin nhắn"><ArrowRight size={17}/></button></form><div className="chat-demo-note">Tin nhắn được lưu trên kho dữ liệu và dùng để cải thiện chất lượng hội nhập.</div></section>}
    <nav className="phone-nav" aria-label="Hỗ trợ"><button className="chat-launch" title="Chat với admin" aria-label={chatOpen ? "Đóng chat với admin" : "Chat với admin"} aria-expanded={chatOpen} onClick={()=>setChatOpen(x=>!x)}><img className="chat-launch-logo" src="/msg_mascost_1.webp" alt="" aria-hidden="true" draggable={false}/><i/></button></nav><div className="phone-bottom"/></div>
    <div className="viewer-sidecopy"><span className="sidecopy-kicker">MỞ LỐI · CẨM NANG NHÂN VIÊN</span><h2>Ngày đầu tiên<br/>bắt đầu từ đây.</h2><p>Tài liệu dành riêng cho <b>{viewerGroup.name}</b>. Mọi thứ bạn cần, ở đúng nơi.</p><button onClick={goAdmin}><LayoutDashboard size={16}/> Chuyển sang quản trị</button><div className="privacy-caption"><LockKeyhole size={15}/> Chỉ xem trực tuyến · Nội dung giới hạn theo nhóm</div></div>
    {toast && <div className="toast-message"><Check size={17}/>{toast}</div>}
  </div>;

  return <div className="admin-app"><aside className="sidebar"><div className="side-brand"><div className="brand-icon"><QrCode size={19}/></div><div><strong>Hội nhập MSG</strong><small>MSG CẦN THƠ PORTAL</small></div></div><div className="sidebar-section"><span className="sidebar-label">KHÔNG GIAN LÀM VIỆC</span><button className={`side-link ${activeTab === "Tổng quan" ? "active" : ""}`} onClick={() => setActiveTab("Tổng quan")}><LayoutDashboard size={18}/> Tổng quan</button><button className={`side-link ${activeTab === "Nhóm nhân viên" ? "active" : ""}`} onClick={() => setActiveTab("Nhóm nhân viên")}><Users size={18}/> Nhóm tài liệu <span className="side-count">{groups.length}</span></button>{admin?.role === "Super Admin" && <button className={`side-link ${activeTab === "Phân quyền" ? "active" : ""}`} onClick={() => setActiveTab("Phân quyền")}><ShieldCheck size={18}/> Phân quyền</button>}  </div>{(admin?.role === "Super Admin" || admin?.role === "Quản trị checklist") && <button className={`side-link ${activeTab === "Nhóm checklist" ? "active" : ""}`} onClick={() => setActiveTab("Nhóm checklist")}><ClipboardCheck size={18}/> Nhóm checklist</button>}<button className={`side-link ${activeTab === "Tin nhắn" ? "active" : ""}`}   onClick={() => {setChatGroup(chatThreads[0]?.name || groups[0]?.name || "");setChatConversationId(chatThreads[0]?.id.startsWith("group:") ? null : chatThreads[0]?.id || null);setActiveTab("Tin nhắn")}}><MessagesSquare size={18}/> Tin nhắn {chatMessages.length > 0 && <span className="side-count">{chatMessages.length}</span>}</button><div className="sidebar-groups"><div className="sidebar-label-row"><span className="sidebar-label">NHÓM CỦA BẠN</span><button onClick={() => openGroupEditor()} title="Thêm nhóm"><Plus size={16}/></button></div>{groups.map(g => <button key={g.id} className={`group-side-link ${activeGroup.id === g.id ? "selected" : ""}`} onClick={() => {setActiveGroupId(g.id);setActiveTab("Nội dung nhóm");}}><i style={{ background: colorMeta[g.tone]?.mark }}/><span>{g.name}</span><ChevronRight size={14}/></button>)}</div><div className="sidebar-bottom"><div className="help-card"><div className="help-icon"><CircleHelp size={17}/></div><b>Cần một chút trợ giúp?</b><p>Đội ngũ MSG Cần Thơ luôn sẵn sàng hỗ trợ.</p><button onClick={() => setToast("Đã gửi yêu cầu đến đội ngũ hỗ trợ.")}>Liên hệ hỗ trợ <ArrowRight size={14}/></button></div><div className="user-profile"><div className="user-avatar">{admin?.name?.[0] || "M"}</div><div className="user-details"><b>{admin?.name || "Minh Anh Nguyễn"}</b><span>{admin?.role || "Quản trị viên"}</span></div><button title="Đăng xuất" onClick={logout}><LogOut size={17}/></button></div></div></aside>
    <main className="admin-main"><header className="topbar"><div className="breadcrumb"><span>Không gian làm việc</span><ChevronRight size={15}/><b>{activeTab === "Nội dung nhóm" ? activeGroup.name : activeTab}</b></div><img className="topbar-jci-logo" src="/jci-logo-topbar.png" alt="Tập đoàn Y khoa Sài Gòn · Chứng nhận JCI Enterprise"/><div className="top-actions"><span className="demo-pill"><span/> MSG Cần Thơ</span><button className="top-icon" onClick={() => setToast("Bạn đã xem hết thông báo mới.")}><Bell size={18}/><i/></button><span className="top-divider"/><div className="top-user"><div className="user-avatar small">{admin?.name?.[0] || "M"}</div><span>{admin?.name || "Minh Anh Nguyễn"}</span><ChevronDown size={15}/></div><button className="outline-btn" onClick={logout}><LogOut size={15}/> Đăng xuất</button></div></header>
    <div className="admin-content">{activeTab === "Nhóm checklist" ? <ChecklistAdmin /> : activeTab === "Tin nhắn" ? <><div className="page-heading"><div><span className="eyebrow">HỖ TRỢ NHÂN VIÊN MỚI</span><h1>Tin nhắn</h1><p>Trao đổi với nhân viên theo nhóm hội nhập.</p></div></div><div className="inbox-layout"><aside className="inbox-threads"><b>HỘI THOẠI</b>{chatThreads.length ? chatThreads.map(g=><button className={chatGroup===g.name?"selected":""} key={g.id}     onClick={()=>{setChatGroup(g.name);setChatConversationId(g.id.startsWith("group:") ? null : g.id)}}><span className="thread-avatar">{g.name[0]}</span><span><strong>{g.name}</strong><small>{chatMessages.filter(m=>m.group===g.name).slice(-1)[0]?.text || "Chưa có tin nhắn"}</small></span></button>) : <p className="inbox-empty">Chưa có hội thoại. Tin nhắn mới của nhân viên sẽ xuất hiện tại đây.</p>}</aside><section className="inbox-chat"><header><span className="thread-avatar">{chatGroup.slice(0,1)}</span><span><b>{chatGroup || "Chọn hội thoại"}</b><small>Nhân viên mới · trao đổi trực tiếp</small></span></header>    <div className="inbox-history">{chatMessages.filter(m=>chatConversationId ? m.conversationId === chatConversationId : m.group===chatGroup).map(m=><div key={m.id} className={`chat-bubble ${m.sender}`}><span>{m.text}</span><small>{m.sender === "admin" ? "Admin · " : "Nhân viên · "}{m.time}</small></div>)}</div><form className="inbox-compose" onSubmit={e=>{e.preventDefault();sendChat("admin")}}><input value={chatDraft} onChange={e=>setChatDraft(e.target.value)} placeholder="Trả lời nhân viên..."/><button className="primary-btn" type="submit"><ArrowRight size={16}/> Gửi phản hồi</button></form><p className="security-small"><ShieldHalf size={14}/> Tin nhắn được lưu trên Supabase và mọi người trong cùng nhóm đều có thể xem.</p></section></div></> : activeTab === "Phân quyền" ? <><div className="page-heading"><div><span className="eyebrow">CÀI ĐẶT HỆ THỐNG</span><h1>Phân quyền quản trị</h1><p>Quản lý người phụ trách và phạm vi truy cập theo nhóm.</p></div><button className="primary-btn" onClick={() => openAccountEditor()}><Plus size={17}/> Thêm người phụ trách</button></div><div className="permission-note"><ShieldHalf size={20}/><span><b>Bảo vệ dữ liệu nhóm</b><small>Người phụ trách chỉ có thể xem và chỉnh sửa các nhóm được phân công.</small></span></div><div className="table-card"><div className="table-heading"><div><h3>Tài khoản được cấp quyền</h3><p>{accounts.length} Tài khoản quản trị trong PostgreSQL </p></div><button className="outline-btn" onClick={() => setToast("Danh s?ch t?i kho?n Supabase.")}><Filter size={15}/> Bộ lọc</button></div><table><thead><tr><th>NGƯỜI DÙNG</th><th>VAI TRÒ</th><th>NHÓM ĐƯỢC QUẢN LÝ</th><th>TRẠNG THÁI</th><th/></tr></thead><tbody>{accounts.map((a,i) => <tr key={a.email}><td><div className="person-cell"><div className={`person-avatar p${i}`}>{a.name[0]}</div><span><b>{a.name}</b><small>{a.email}</small></span></div></td><td><span className={`role-badge ${a.role === "Super Admin" ? "super" : "manager"}`}>{a.role}</span></td><td><div className="assigned-groups">{a.groups.map(g=><span key={g}>{g}</span>)}</div></td><td><span className="status-active" style={!a.isActive || !a.hasPassword ? { color: "#936b26" } : undefined}><i style={!a.isActive || !a.hasPassword ? { background: "#d5a540" } : undefined}/> {!a.isActive ? "Đã vô hiệu hóa" : a.hasPassword ? "Đang hoạt động" : "Cần đặt mật khẩu"}</span></td><td><button className="more-button" onClick={() => openAccountEditor(a)} title="Chỉnh sửa user"><Settings2 size={16}/></button><button className="more-button" title="Reset mật khẩu" onClick={() => resetAccountPassword(a)}><KeyRound size={15}/></button><button className="more-button" title="Xóa user" onClick={() => deleteAccount(a)}><X size={15}/></button></td></tr>)}</tbody></table><div className="table-foot">Tài khoản được phân quyền theo quy định, Không chia sẽ dưới bất kỳ hình thức nào.</div></div></> : activeTab === "Nhóm nhân viên" ? <><div className="page-heading"><div><span className="eyebrow">TỔ CHỨC</span><h1>Nhóm tài liệu</h1><p>Tổ chức tài liệu theo nhóm, mỗi nhóm một mã QR riêng.</p></div>{admin?.role === "Super Admin" && <button className="primary-btn" onClick={() => openGroupEditor()}><Plus size={17}/> Thêm nhóm tài liệu</button>}</div><div className="group-cards">{filteredGroups.map(g=><div key={g.id} className="group-card"><div className="group-card-top"><span className="group-big-avatar" style={{background:colorMeta[g.tone]?.soft,color:colorMeta[g.tone]?.ink}}><Building2 size={21}/></span><button onClick={()=>{setActiveGroupId(g.id);setModal("qr")}}><QrCode size={17}/></button></div><h3>{g.name}</h3><p>{g.people} thành viên · {g.items.length} tài liệu</p><div className="group-card-actions"><button onClick={()=>{setActiveGroupId(g.id);setActiveTab("Nội dung nhóm")}}>Quản lý nội dung <ArrowRight size={15}/></button><div style={{display:"flex",gap:6}}><button className="more-button" onClick={()=>{openGroupEditor(g)}} title={`Đổi tên nhóm ${g.name}`} aria-label={`Đổi tên nhóm ${g.name}`}><Settings2 size={16}/></button>{admin?.role === "Super Admin" && <button className="more-button" style={{color:"#b54747"}} title="Xóa nhóm" aria-label={`Xóa nhóm ${g.name}`} onClick={() => void deleteGroup(g)}><X size={15}/></button>}</div></div></div>)}</div></> : <><div className="page-heading"><div><span className="eyebrow">{currentDateLabel}</span><h1>{activeTab === "Nội dung nhóm" ? activeGroup.name : `Chào, ${admin?.name || "bạn"}`}<span className="heading-sparkle">✳</span></h1><p>{activeTab === "Nội dung nhóm" ? "Quản lý nội dung và mã QR cho nhóm nhân viên này." : "Cùng xem nhanh những gì đang diễn ra trong cổng hội nhập."}</p></div><button className="date-btn"><span className="date-square">{currentDay}</span><span>{currentMonthYear}</span><ChevronDown size={14}/></button></div>
      <div className="stat-grid"><div className="stat-card"><div className="stat-top"><span className="stat-icon green"><Users size={18}/></span><span className="stat-caption">TẤT CẢ NHÓM</span><MoreHorizontal size={17}/></div><div className="stat-main"><strong>{dashboardMetrics ? dashboardMetrics.groupCount.toString().padStart(2,"0") : "—"}</strong><span className="stat-trend neutral">Đang hoạt động</span></div><span className="stat-bottom">Nhóm đang hoạt động</span></div><div className="stat-card"><div className="stat-top"><span className="stat-icon blue"><Eye size={18}/></span><span className="stat-caption">LƯỢT XEM TÀI LIỆU</span><MoreHorizontal size={17}/></div><div className="stat-main"><strong>{dashboardMetrics ? dashboardMetrics.viewCount.toLocaleString("vi-VN") : "—"}</strong><span className="stat-trend neutral">Tổng lượt xem</span></div><span className="stat-bottom">Lượt mở tài liệu trong nhóm</span></div><div className="stat-card"><div className="stat-top"><span className="stat-icon orange"><FolderOpen size={18}/></span><span className="stat-caption">TÀI LIỆU</span><MoreHorizontal size={17}/></div><div className="stat-main"><strong>{dashboardMetrics ? dashboardMetrics.contentCount.toString().padStart(2,"0") : "—"}</strong><span className="stat-trend neutral">Đang sử dụng</span></div><span className="stat-bottom">PDF, hình ảnh & hướng dẫn</span></div></div>
      <div className="workspace-grid"><section className="groups-panel"><div className="panel-heading"><div><span className="eyebrow">KHÔNG GIAN CỦA BẠN</span><h2>Nhóm hội nhập <span>{groups.length}</span></h2></div><button className="text-link" onClick={()=>setActiveTab("Nhóm nhân viên")}>Xem tất cả <ArrowRight size={15}/></button></div><div className="groups-list">{filteredGroups.map(g=><div key={g.id} className={`group-row ${g.id===activeGroup.id&&activeTab==="Nội dung nhóm"?"focus":""}`} onClick={()=>{setActiveGroupId(g.id);setActiveTab("Nội dung nhóm")}}><span className="group-row-icon" style={{background:colorMeta[g.tone]?.soft,color:colorMeta[g.tone]?.ink}}><BriefcaseBusiness size={19}/></span><span className="group-row-main"><b>{g.name}</b><small><Users size={13}/>{g.people} nhân viên <i/> <FileText size={13}/>{g.items.length} tài liệu</small></span><div className="qr-mini" onClick={e=>{e.stopPropagation();setActiveGroupId(g.id);setModal("qr")}}><QrCode size={17}/><span>Mã QR</span></div><button className="row-more" onClick={e=>{e.stopPropagation();openGroupEditor(g)}}><MoreHorizontal size={18}/></button></div>)}</div><button className="create-group-link" onClick={()=>openGroupEditor()}><span><Plus size={16}/></span> Tạo nhóm hội nhập mới</button></section>
      <aside className="quick-panel"><div className="quick-header"><div><span className="eyebrow">TRUY CẬP NHANH</span><h2>Mã QR nhóm</h2></div><button onClick={()=>setModal("qr")}><MoreHorizontal size={18}/></button></div><div className="quick-qr-wrap"><img src={qrImage(qrUrl,156)} alt="Mã QR nhóm"/><span className="qr-center-logo"><QrCode size={16}/></span></div><div className="quick-group-name"><span className="online-dot"/>{activeGroup.name}</div><p>Quét mã để mở tài liệu dành riêng cho nhóm này.</p><div className="quick-actions"><button className="primary-btn compact" onClick={()=>setModal("qr")}><Eye size={15}/> Xem mã QR</button><button className="icon-action" onClick={()=>setToast("Mã QR có thể tải trong cửa sổ xem mã.")} title="Tải mã"><Download size={16}/></button></div><div className="share-link"><span>{qrUrl.replace(window.location.origin, "")}</span><button onClick={()=>{navigator.clipboard?.writeText(qrUrl);setToast("Đã sao chép liên kết QR.")}}>Sao chép</button></div></aside></div>
      <div className="content-panel"><div className="content-heading"><div><span className="eyebrow">CẬP NHẬT GẦN ĐÂY</span><h2>Nội dung nhóm <span className="muted-count">{activeGroup.items.length}</span></h2></div><div className="content-tools"><div className="search-box"><Search size={16}/><input placeholder="Tìm nội dung..." value={searchTerm} onChange={e=>setSearchTerm(e.target.value)}/></div><button className="primary-btn compact" onClick={()=>openItemEditor()}><Plus size={16}/> Thêm nội dung</button></div></div><div className="content-table-wrap"><table className="content-table"><thead><tr><th>TÊN NỘI DUNG</th><th>LOẠI</th><th>CẬP NHẬT</th><th>TRẠNG THÁI</th><th/></tr></thead><tbody>{activeGroup.items.map((item,index)=>{const Icon=iconFor(item.kind);return <tr key={item.id}><td><div className="content-name"><span className={`content-type-icon ${item.kind}`}><Icon size={17}/></span><span><b>{item.title}</b><small>{item.desc}</small></span></div></td><td><span className={`type-pill ${item.kind}`}>{kindName(item.kind)}</span></td><td>{item.updated}</td><td><span className="status-active"><i/> Đang hiển thị</span></td><td><div className="table-actions"><button title="Lên" onClick={()=>moveItem(index,-1)}><ArrowUp size={15}/></button><button title="Xuống" onClick={()=>moveItem(index,1)}><ArrowDown size={15}/></button><button title="Sửa" onClick={()=>openItemEditor(item)}><Settings2 size={15}/></button><button title="Xóa" onClick={()=>deleteItem(item.id)}><X size={15}/></button></div></td></tr>})}</tbody></table>{activeGroup.items.length===0&&<div className="empty-state"><BookOpen size={25}/><b>Chưa có nội dung</b><span>Thêm tài liệu đầu tiên cho nhóm này.</span></div>}</div></div>
      </>}
    </div></main>
    {modal && <div className="modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget&&!uploadingItemFile)setModal(null)}}><div className={`modal-card ${modal === "qr" ? "qr-modal" : ""}`}>
      <button className="modal-close" onClick={()=>setModal(null)} disabled={uploadingItemFile}><X size={18}/></button>
      {modal === "group" && <><div className="modal-symbol"><Building2 size={21}/></div><span className="eyebrow">NHÓM NHÂN VIÊN</span><h2>{groupEditingId ? "Sửa thông tin nhóm" : "Tạo nhóm mới"}</h2><p className="modal-intro">Mỗi nhóm có đường dẫn QR riêng để nhân viên tra cứu tài liệu.</p><label>Tên nhóm<input autoFocus value={groupName} onChange={e=>setGroupName(e.target.value)} placeholder="Ví dụ: Khối Kinh doanh" onKeyDown={e=>e.key==="Enter"&&(groupEditingId ? renameGroup() : createGroup())}/></label><div className="modal-button-row"><button className="outline-btn" onClick={()=>setModal(null)}>Hủy</button><button className="primary-btn" onClick={()=>groupEditingId ? renameGroup() : createGroup()}>{groupEditingId ? "Lưu thay đổi" : "Tạo nhóm"}</button></div></>}
      {modal === "item" && <><div className="modal-symbol"><CloudUpload size={21}/></div><span className="eyebrow">NỘI DUNG · {activeGroup.name}</span><h2>{editingItem ? "Chỉnh sửa nội dung" : "Thêm nội dung mới"}</h2><p className="modal-intro">Thêm hướng dẫn, tài liệu hoặc hình ảnh cho nhóm này.</p><label>Tên hiển thị<input autoFocus value={itemTitle} onChange={e=>setItemTitle(e.target.value)} placeholder="Ví dụ: Quy trình ngày đầu"/></label><label>Mô tả ngắn<input value={itemDesc} onChange={e=>setItemDesc(e.target.value)} placeholder="Mô tả để nhân viên dễ nhận biết"/></label><label>Loại nội dung<select value={itemKind} onChange={e=>{setItemKind(e.target.value as Kind);setSelectedItemFile(null)}}><option value="text">Đoạn hướng dẫn</option><option value="pdf">File PDF</option><option value="image">Hình ảnh</option></select></label>{itemKind==="text"?<label>Nội dung hướng dẫn<textarea value={itemBody} onChange={e=>setItemBody(e.target.value)} rows={4} placeholder="Nhập nội dung hướng dẫn..."/></label>:<div className="upload-placeholder"><CloudUpload size={20}/><span><b>{selectedItemFile?.name || (editingItem?.kind===itemKind&&editingItem.src?"Tệp hiện tại đã tải lên":"Chọn tệp cần tải lên")}</b><small>{selectedItemFile?`${(selectedItemFile.size/1024/1024).toFixed(2)} MB · tối đa 20 MB`:editingItem?.kind===itemKind&&editingItem.src?"Chọn tệp mới nếu muốn thay thế":"PDF, JPG, PNG, GIF hoặc WebP · tối đa 20 MB"}</small></span><input key={itemKind} type="file" accept={itemKind==="pdf"?"application/pdf,.pdf":"image/jpeg,image/png,image/gif,image/webp,.jpg,.jpeg,.png,.gif,.webp"} onChange={e=>{const file=e.target.files?.[0];if(!file)return;if(file.size>20*1024*1024){setSelectedItemFile(null);setToast("Kích thước tệp không được vượt quá 20 MB.");e.currentTarget.value="";return;}setSelectedItemFile(file);if(!itemTitle.trim())setItemTitle(file.name.replace(/\.[^.]+$/,""));}}/></div>}<div className="modal-button-row"><button className="outline-btn" onClick={()=>setModal(null)} disabled={uploadingItemFile}>Hủy</button><button className="primary-btn" onClick={()=>void saveItem()} disabled={uploadingItemFile}>{uploadingItemFile?"Đang tải lên...":editingItem?"Lưu thay đổi":"Thêm vào nhóm"}</button></div><p className="security-small"><ShieldHalf size={14}/> Tài liệu phải được phê duyệt bởi các cấp có thẩm quyền ở MSG Cần Thơ.</p></>}
      {modal === "qr" && <><span className="eyebrow">MÃ TRA CỨU RIÊNG</span><h2>{activeGroup.name}</h2><p className="modal-intro">Dùng mã này trên tài liệu chào đón hoặc gửi trực tiếp cho thành viên nhóm.</p><div className="large-qr"><img src={qrImage(`${window.location.origin}/g/${activeGroup.slug}`,300)} alt={`QR ${activeGroup.name}`}/><span><QrCode size={18}/></span></div><div className="qr-url">{`${window.location.origin}/g/${activeGroup.slug}`}<button onClick={()=>{navigator.clipboard?.writeText(`${window.location.origin}/g/${activeGroup.slug}`);setToast("Đã sao chép liên kết.")}}>Sao chép</button></div><a className="download-qr" href={qrImage(`${window.location.origin}/g/${activeGroup.slug}`,700)} download={`QR-${activeGroup.slug}.png`}><Download size={16}/> Tải mã QR dạng PNG</a><div className="qr-modal-foot">Mã QR trỏ đến trang tra cứu tài liệu của nhóm.</div></>}
      {modal === "access" && <><div className="modal-symbol"><ShieldCheck size={21}/></div><span className="eyebrow">QUẢN LÝ USER</span><h2>{accountEditing ? "Sửa thông tin user" : "Tạo user mới"}</h2><p className="modal-intro">Thiết lập hồ sơ, vai trò và phạm vi nhóm được quản lý.</p><label>Họ và tên<input value={accountName} onChange={e=>setAccountName(e.target.value)} placeholder="Nguyễn Văn A"/></label><label>Email đăng nhập<input type="email" value={accountEmail} onChange={e=>setAccountEmail(e.target.value)} placeholder="ten@congty.vn" disabled={!!accountEditing}/></label><label>Vai trò<select value={accountRole} onChange={e=>setAccountRole(e.target.value)}><option>Phụ trách nhóm</option><option>Super Admin</option><option>Quản trị checklist</option></select></label>{accountRole !== "Super Admin" && <div className="permission-picks"><span>NHÓM ĐƯỢC QUẢN LÝ · CHỌN NHIỀU</span><div className="permission-group-list" role="group" aria-label="Nhóm được quản lý">{groups.length ? groups.map(g=>{const selected=accountGroups.includes(g.name);return <button type="button" aria-pressed={selected} key={g.id} className={`permission-group-option ${selected?"selected":""}`} onClick={()=>setAccountGroups(current=>selected?current.filter(name=>name!==g.name):[...current,g.name])}><span>{g.name}</span><span className="permission-group-mark">{selected&&<Check size={14}/>}</span></button>}) : <p className="permission-groups-empty">Chưa có nhóm để phân quyền.</p>}</div></div>}<div className="modal-button-row"><button className="outline-btn" onClick={()=>setModal(null)}>Hủy</button><button className="primary-btn" onClick={saveAccount}>{accountEditing?"Lưu thay đổi":"Tạo user"}</button></div><p className="security-small"><ShieldHalf size={14}/> Hồ sơ được lưu trong Supabase. Đặt mật khẩu và kích hoạt tài khoản mới bằng nút Reset mật khẩu.</p></>}
    </div></div>}
    {passwordAccount && <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) closePasswordReset(); }}>
      <div className="modal-card" role="dialog" aria-modal="true" aria-labelledby="password-reset-title">
        <button className="modal-close" onClick={closePasswordReset} aria-label="Đóng"><X size={18}/></button>
        <div className="modal-symbol"><KeyRound size={21}/></div>
        <span className="eyebrow">BẢO MẬT TÀI KHOẢN</span>
        <h2 id="password-reset-title">Đặt lại mật khẩu</h2>
        <p className="modal-intro">Tạo mật khẩu mới cho {passwordAccount.email}. Mật khẩu cần ít nhất 12 ký tự và sẽ kích hoạt tài khoản.</p>
        <label>Mật khẩu mới<input autoFocus type="password" autoComplete="new-password" minLength={12} maxLength={1024} value={newAccountPassword} onChange={e => setNewAccountPassword(e.target.value)}/></label>
        <label>Xác nhận mật khẩu<input type="password" autoComplete="new-password" minLength={12} maxLength={1024} value={confirmAccountPassword} onChange={e => setConfirmAccountPassword(e.target.value)}/></label>
        <p className="security-small"><ShieldHalf size={14}/> Các phiên đăng nhập hiện tại của tài khoản sẽ bị đăng xuất. Mật khẩu mới không được gửi qua email.</p>
        <div className="modal-button-row">
          <button className="outline-btn" onClick={closePasswordReset}>Hủy</button>
          <button className="primary-btn" onClick={() => void saveAccountPassword()}>Cập nhật mật khẩu</button>
        </div>
      </div>
    </div>}
    {toast && <div className="toast-message"><Check size={17}/>{toast}</div>}
    <div className="demo-ribbon">Phần mềm được xây dựng bởi Quý IT </div>
  </div>;
}
