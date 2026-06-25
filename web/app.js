const defaultSettings = {
  appName: "AGI Memory",
  language: "zh-CN",
  theme: "dark",
  accentColor: "#0f766e",
  memoryListLimit: 50,
  defaultMemoryType: "fact",
  defaultImportance: 3,
  defaultConfidence: 0.8,
  confirmBeforeDelete: true,
  autoRebuildLinks: false,
  showGraphOnStartup: false,
  logRetentionDays: 14,
  paths: {},
};

const state = {
  memories: [],
  activeType: "",
  searchMode: "exact",
  searchVisible: false,
  selected: null,
  settings: { ...defaultSettings },
};
const systemTheme = window.matchMedia("(prefers-color-scheme: dark)");

const els = {
  status: document.querySelector("#status"),
  list: document.querySelector("#memoryList"),
  searchPanel: document.querySelector("#searchPanel"),
  search: document.querySelector("#searchInput"),
  searchBtn: document.querySelector("#searchBtn"),
  searchModeBtn: document.querySelector("#searchModeBtn"),
  searchModeMenu: document.querySelector("#searchModeMenu"),
  searchToggleBtn: document.querySelector("#searchToggleBtn"),
  filters: document.querySelector("#filters"),
  newBtn: document.querySelector("#newBtn"),
  refreshBtn: document.querySelector("#refreshBtn"),
  rebuildBtn: document.querySelector("#rebuildBtn"),
  graphBtn: document.querySelector("#graphBtn"),
  settingsBtn: document.querySelector("#settingsBtn"),
  settingsOverlay: document.querySelector("#settingsOverlay"),
  graphPanel: document.querySelector("#graphPanel"),
  graphSvg: document.querySelector("#memoryGraph"),
  graphHint: document.querySelector("#graphHint"),
  graphDetail: document.querySelector("#graphDetail"),
  graphFocusBtn: document.querySelector("#graphFocusBtn"),
  graphReflowBtn: document.querySelector("#graphReflowBtn"),
  relatedStatus: document.querySelector("#relatedStatus"),
  relatedList: document.querySelector("#relatedList"),
  form: document.querySelector("#memoryForm"),
  title: document.querySelector("#editorTitle"),
  meta: document.querySelector("#metaLine"),
  id: document.querySelector("#memoryId"),
  type: document.querySelector("#type"),
  summary: document.querySelector("#summary"),
  content: document.querySelector("#content"),
  tags: document.querySelector("#tags"),
  importance: document.querySelector("#importance"),
  importanceValue: document.querySelector("#importanceValue"),
  confidence: document.querySelector("#confidence"),
  confidenceValue: document.querySelector("#confidenceValue"),
  deleteBtn: document.querySelector("#deleteBtn"),
  clearBtn: document.querySelector("#clearBtn"),
  settingsPanel: document.querySelector("#settingsPanel"),
  settingsStatus: document.querySelector("#settingsStatus"),
  settingsForm: document.querySelector("#settingsForm"),
  closeSettingsBtn: document.querySelector("#closeSettingsBtn"),
  settingAppName: document.querySelector("#settingAppName"),
  settingTheme: document.querySelectorAll("input[name='settingTheme']"),
  settingAccentColor: document.querySelector("#settingAccentColor"),
  accentSwatches: document.querySelector("#accentSwatches"),
  settingConfirmDelete: document.querySelector("#settingConfirmDelete"),
  settingShowGraph: document.querySelector("#settingShowGraph"),
  settingListLimit: document.querySelector("#settingListLimit"),
  settingDefaultType: document.querySelector("#settingDefaultType"),
  settingDefaultImportance: document.querySelector("#settingDefaultImportance"),
  settingDefaultConfidence: document.querySelector("#settingDefaultConfidence"),
  settingAutoRebuild: document.querySelector("#settingAutoRebuild"),
  settingLogRetention: document.querySelector("#settingLogRetention"),
  pathList: document.querySelector("#pathList"),
  reloadLogsBtn: document.querySelector("#reloadLogsBtn"),
  logList: document.querySelector("#logList"),
  resetSettingsBtn: document.querySelector("#resetSettingsBtn"),
};

function tagList(value) {
  return String(value || "").split(",").map((item) => item.trim()).filter(Boolean);
}

function setStatus(text) {
  els.status.textContent = text;
}

function modeName(mode) {
  const names = { exact: "精确", hybrid: "混合", semantic: "智能" };
  return names[mode] || "精确";
}

async function api(path, options = {}) {
  const response = await fetch(path, { headers: { "Content-Type": "application/json" }, ...options });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "请求失败");
  return data;
}

function currentThemeChoice() {
  return document.querySelector("input[name='settingTheme']:checked")?.value || state.settings.theme || "dark";
}

function resolvedTheme(theme) {
  if (theme === "system") return systemTheme.matches ? "dark" : "light";
  return theme === "light" ? "light" : "dark";
}

function hexToRgb(hex) {
  const clean = String(hex || defaultSettings.accentColor).replace("#", "");
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return [15, 118, 110];
  return [parseInt(clean.slice(0, 2), 16), parseInt(clean.slice(2, 4), 16), parseInt(clean.slice(4, 6), 16)];
}

function mixWithBlack(hex, amount = 0.2) {
  const [r, g, b] = hexToRgb(hex).map((value) => Math.round(value * (1 - amount)));
  return `rgb(${r}, ${g}, ${b})`;
}

function applyAppearance(settings = state.settings) {
  const theme = resolvedTheme(settings.theme || "dark");
  const accent = settings.accentColor || defaultSettings.accentColor;
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.setProperty("--accent", accent);
  document.documentElement.style.setProperty("--accent-strong", mixWithBlack(accent, theme === "dark" ? 0.08 : 0.24));
  document.documentElement.style.setProperty("--accent-soft", `rgba(${hexToRgb(accent).join(", ")}, ${theme === "dark" ? 0.18 : 0.12})`);
}

function previewAppearance() {
  applyAppearance({ theme: currentThemeChoice(), accentColor: els.settingAccentColor.value });
}

async function loadSettings() {
  state.settings = { ...defaultSettings, ...(await api("/api/settings")) };
  document.title = state.settings.appName;
  document.querySelector(".brand h1").textContent = state.settings.appName;
  applyAppearance();
  fillSettingsForm();
}

function fillSettingsForm() {
  const settings = state.settings;
  els.settingAppName.value = settings.appName;
  els.settingTheme.forEach((input) => {
    input.checked = input.value === (settings.theme || "dark");
  });
  els.settingAccentColor.value = settings.accentColor || defaultSettings.accentColor;
  markActiveSwatch(els.settingAccentColor.value);
  els.settingConfirmDelete.checked = settings.confirmBeforeDelete;
  els.settingShowGraph.checked = settings.showGraphOnStartup;
  els.settingListLimit.value = settings.memoryListLimit;
  els.settingDefaultType.value = settings.defaultMemoryType;
  els.settingDefaultImportance.value = settings.defaultImportance;
  els.settingDefaultConfidence.value = settings.defaultConfidence;
  els.settingAutoRebuild.checked = settings.autoRebuildLinks;
  els.settingLogRetention.value = settings.logRetentionDays;
  renderPaths(settings.paths || {});
}

function collectSettings() {
  return {
    appName: els.settingAppName.value.trim() || defaultSettings.appName,
    theme: currentThemeChoice(),
    accentColor: els.settingAccentColor.value || defaultSettings.accentColor,
    memoryListLimit: Number(els.settingListLimit.value),
    defaultMemoryType: els.settingDefaultType.value,
    defaultImportance: Number(els.settingDefaultImportance.value),
    defaultConfidence: Number(els.settingDefaultConfidence.value),
    confirmBeforeDelete: els.settingConfirmDelete.checked,
    autoRebuildLinks: els.settingAutoRebuild.checked,
    showGraphOnStartup: els.settingShowGraph.checked,
    logRetentionDays: Number(els.settingLogRetention.value),
  };
}

function renderPaths(paths) {
  const labels = { project: "项目", database: "数据库", logs: "日志", settings: "设置" };
  els.pathList.innerHTML = Object.entries(paths).map(([key, value]) => `
    <div class="path-row">
      <span>${escapeHtml(labels[key] || key)}</span>
      <code>${escapeHtml(value)}</code>
    </div>
  `).join("");
}

async function saveSettings(event) {
  event.preventDefault();
  const result = await api("/api/settings", { method: "PUT", body: JSON.stringify(collectSettings()) });
  state.settings = { ...defaultSettings, ...result };
  document.title = state.settings.appName;
  document.querySelector(".brand h1").textContent = state.settings.appName;
  applyAppearance();
  fillSettingsForm();
  await loadLogs();
  await loadMemories();
  els.settingsStatus.textContent = result.removedLogs ? `设置已保存，清理 ${result.removedLogs} 个旧日志` : "设置已保存";
}

async function resetSettings() {
  state.settings = { ...defaultSettings, paths: state.settings.paths || {} };
  fillSettingsForm();
  applyAppearance(state.settings);
  els.settingsStatus.textContent = "已恢复默认值，点击保存后生效";
}

async function loadLogs() {
  const data = await api("/api/logs");
  const logs = data.results || [];
  if (!logs.length) {
    els.logList.innerHTML = `<div class="meta">暂无日志文件</div>`;
    return;
  }
  els.logList.innerHTML = logs.map((item) => `
    <div class="log-row">
      <strong>${escapeHtml(item.name)}</strong>
      <span>${formatBytes(item.size)} · ${escapeHtml(item.updated_at)}</span>
    </div>
  `).join("");
}

function formatBytes(value) {
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / 1024 / 1024).toFixed(1)} MB`;
}

async function loadMemories() {
  const params = new URLSearchParams();
  const q = els.search.value.trim();
  if (q) params.set("q", q);
  if (q) params.set("mode", state.searchMode);
  if (state.activeType) params.append("type", state.activeType);
  params.set("limit", String(state.settings.memoryListLimit || 50));

  const currentModeName = modeName(state.searchMode);
  const action = q ? `${currentModeName}搜索“${q}”` : "加载记忆";
  setStatus(`${action}中`);
  els.searchBtn.disabled = true;

  try {
    const data = await api(`/api/memories?${params.toString()}`);
    state.memories = data.results || [];
    setStatus(q ? `${currentModeName}搜索：${state.memories.length} 条结果` : `${state.memories.length} 条记忆`);
    renderList(q);
  } catch (error) {
    state.memories = [];
    setStatus(`${action}失败`);
    els.list.innerHTML = `<div class="empty-state"><strong>${escapeHtml(action)}失败</strong><span>${escapeHtml(error.message || "请查看日志获取详细信息")}</span></div>`;
  } finally {
    els.searchBtn.disabled = false;
  }
}

function searchTerms(query) {
  const raw = String(query || "").trim();
  if (!raw) return [];
  const parts = raw.split(/[\s,，]+/).filter(Boolean);
  return [...new Set([raw, ...parts].filter((item) => item.length > 0))].sort((a, b) => b.length - a.length);
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function highlightText(value, terms) {
  let html = escapeHtml(value);
  for (const term of terms) {
    if (!term) continue;
    const pattern = new RegExp(escapeRegExp(escapeHtml(term)), "gi");
    html = html.replace(pattern, (match) => `<mark>${match}</mark>`);
  }
  return html;
}

function snippetFor(item, query) {
  const source = item.content || item.summary || "";
  const lower = source.toLowerCase();
  const needle = String(query || "").trim().toLowerCase();
  if (!needle) return source.slice(0, 90);
  const index = lower.indexOf(needle);
  if (index < 0) return source.slice(0, 90);
  const start = Math.max(0, index - 28);
  const end = Math.min(source.length, index + needle.length + 46);
  return `${start > 0 ? "..." : ""}${source.slice(start, end)}${end < source.length ? "..." : ""}`;
}

function renderList(query = "") {
  if (!state.memories.length) {
    const message = query ? `${modeName(state.searchMode)}搜索没有找到“${query}”` : "没有匹配的记忆";
    const hint = query ? "可以换个关键词，或切换搜索模式再试。" : "可以先新增一条记忆。";
    els.list.innerHTML = `<div class="empty-state"><strong>${escapeHtml(message)}</strong><span>${escapeHtml(hint)}</span></div>`;
    return;
  }
  const terms = searchTerms(query);
  els.list.innerHTML = state.memories.map((item) => {
    const title = item.summary || item.content.slice(0, 42);
    const snippet = query ? snippetFor(item, query) : title;
    const tags = (item.tags || []).map((tag) => `<span class="tag">${highlightText(tag, terms)}</span>`).join("");
    const active = state.selected && state.selected.id === item.id ? " active" : "";
    return `<button class="memory-item${active}" data-id="${item.id}">
      <strong>${escapeHtml(item.type)} · importance ${item.importance}</strong>
      <span class="content">${highlightText(snippet, terms)}</span>
      <span class="chips">${tags}</span>
    </button>`;
  }).join("");
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function selectMemory(memory) {
  state.selected = memory;
  els.id.value = memory.id || "";
  els.type.value = memory.type || state.settings.defaultMemoryType || "fact";
  els.summary.value = memory.summary || "";
  els.content.value = memory.content || "";
  els.tags.value = (memory.tags || []).join(", ");
  els.importance.value = memory.importance || state.settings.defaultImportance || 3;
  els.confidence.value = memory.confidence ?? state.settings.defaultConfidence ?? 0.8;
  syncRangeLabels();
  els.title.textContent = memory.id ? "编辑记忆" : "新增记忆";
  els.meta.textContent = memory.id ? `${memory.id} · ${memory.updated_at || ""}` : "尚未保存";
  renderList(els.search.value.trim());
  loadRelated(memory.id).catch((error) => {
    els.relatedStatus.textContent = error.message;
  });
}

function newMemory() {
  selectMemory({
    id: "",
    type: state.settings.defaultMemoryType || "fact",
    summary: "",
    content: "",
    tags: [],
    importance: state.settings.defaultImportance || 3,
    confidence: state.settings.defaultConfidence ?? 0.8,
  });
}

function syncRangeLabels() {
  els.importanceValue.textContent = els.importance.value;
  els.confidenceValue.textContent = els.confidence.value;
}

async function maybeRebuildLinks() {
  if (!state.settings.autoRebuildLinks) return;
  await rebuildLinks();
}

async function saveMemory(event) {
  event.preventDefault();
  const payload = {
    type: els.type.value,
    summary: els.summary.value.trim(),
    content: els.content.value.trim(),
    tags: tagList(els.tags.value),
    importance: Number(els.importance.value),
    confidence: Number(els.confidence.value),
  };
  if (!payload.content) {
    setStatus("内容不能为空");
    return;
  }
  if (els.id.value) {
    await api(`/api/memories/${encodeURIComponent(els.id.value)}`, { method: "PUT", body: JSON.stringify(payload) });
  } else {
    await api("/api/memories", { method: "POST", body: JSON.stringify(payload) });
  }
  await maybeRebuildLinks();
  await loadMemories();
  const match = state.memories.find((item) => item.content === payload.content) || state.memories[0];
  if (match) selectMemory(match);
}

async function deleteMemory() {
  if (!els.id.value) return;
  if (state.settings.confirmBeforeDelete && !confirm("确定删除这条记忆吗？")) return;
  await api(`/api/memories/${encodeURIComponent(els.id.value)}`, { method: "DELETE" });
  await maybeRebuildLinks();
  await loadMemories();
  newMemory();
}

async function loadRelated(memoryId) {
  if (!memoryId) {
    els.relatedStatus.textContent = "选择一条记忆查看联系";
    els.relatedList.innerHTML = "";
    return;
  }
  const data = await api(`/api/memories/${encodeURIComponent(memoryId)}/related?limit=8`);
  const items = data.results || [];
  els.relatedStatus.textContent = `${items.length} 条联系`;
  if (!items.length) {
    els.relatedList.innerHTML = `<div class="meta">暂无自动关联</div>`;
    return;
  }
  els.relatedList.innerHTML = items.map((item) => {
    const title = item.summary || item.content.slice(0, 70);
    const reasons = (item.reasons || []).join(" · ");
    return `<button class="related-item" data-id="${item.id}">
      <span><span class="weight">${Number(item.weight).toFixed(2)}</span> ${escapeHtml(item.type)} · ${escapeHtml(title)}</span>
      <span class="meta">${escapeHtml(reasons || item.relation || "related")}</span>
    </button>`;
  }).join("");
}

async function rebuildLinks() {
  const result = await api("/api/links/rebuild", { method: "POST", body: "{}" });
  setStatus(`已重建 ${result.memories} 条记忆的 ${result.links} 个候选联系`);
  if (state.selected && state.selected.id) await loadRelated(state.selected.id);
}

function svgEl(tag, attrs) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  Object.entries(attrs || {}).forEach(([key, value]) => el.setAttribute(key, String(value)));
  return el;
}

function nodeTitle(item) {
  return item.summary || item.name || item.content || item.id || '未命名记忆';
}

function nodeColor(type) {
  return ({ fact: '#22d3ee', event: '#a78bfa', lesson: '#f59e0b', preference: '#34d399', project: '#fb7185', note: '#60a5fa' })[type] || state.settings.accentColor || defaultSettings.accentColor;
}

function renderGraphDetail(item, label) {
  els.graphDetail.innerHTML = '<div class="graph-detail-head"><strong>' + escapeHtml(nodeTitle(item)) + '</strong><span>' + escapeHtml(label || item.type || 'memory') + '</span></div><p>' + escapeHtml(item.content || item.summary || '暂无详情') + '</p>';
  els.graphDetail.classList.remove('hidden');
}

function stopGraphAnimation() {
  if (state.graphFrame) {
    cancelAnimationFrame(state.graphFrame);
    state.graphFrame = 0;
  }
}

function projectGraphPoint(point, scene) {
  const cosY = Math.cos(scene.rotationY);
  const sinY = Math.sin(scene.rotationY);
  const cosX = Math.cos(scene.rotationX);
  const sinX = Math.sin(scene.rotationX);
  const x1 = point.x * cosY - point.z * sinY;
  const z1 = point.x * sinY + point.z * cosY;
  const y1 = point.y * cosX - z1 * sinX;
  const z2 = point.y * sinX + z1 * cosX;
  const depth = scene.camera + z2;
  const scale = scene.camera / Math.max(180, depth);
  return {
    x: scene.centerX + x1 * scale,
    y: scene.centerY + y1 * scale,
    z: z2,
    scale,
    depth,
  };
}

function buildGraphScene(graph, focusId) {
  const entities = graph.entities || [];
  const relations = graph.relations || [];
  if (!entities.length) {
    state.graphScene = null;
    els.graphSvg.replaceChildren();
    els.graphHint.textContent = '暂无图谱数据，先保存一些记忆。';
    els.graphDetail.classList.add('hidden');
    stopGraphAnimation();
    return null;
  }

  const center = entities.find((item) => item.id === focusId) || entities[0];
  const score = new Map(entities.map((item) => [item.id, item.id === center.id ? 999 : 0]));
  const byName = new Map(entities.map((item) => [item.name, item]));
  relations.forEach((rel) => {
    const from = byName.get(rel.from_entity);
    const to = byName.get(rel.to_entity);
    if (!from || !to) return;
    score.set(from.id, (score.get(from.id) || 0) + Number(rel.weight || rel.confidence || 0.3));
    score.set(to.id, (score.get(to.id) || 0) + Number(rel.weight || rel.confidence || 0.3));
  });

  const nodes = [...entities]
    .sort((a, b) => (score.get(b.id) || 0) - (score.get(a.id) || 0))
    .slice(0, 26)
    .map((item, index, list) => {
      if (item.id === center.id) {
        return {
          item,
          base: { x: 0, y: 0, z: 0 },
          orbit: 0,
          phase: 0,
          radius: 30,
        };
      }
      const orbitalIndex = Math.max(0, index - 1);
      const innerRing = orbitalIndex < 9;
      const spread = innerRing ? 9 : Math.max(1, list.length - 10);
      const pos = innerRing ? orbitalIndex : orbitalIndex - 9;
      const angle = (pos / spread) * Math.PI * 2 + state.graphShuffle * 0.73;
      const ring = innerRing ? 170 : 290;
      const lift = innerRing ? ((orbitalIndex % 3) - 1) * 62 : ((orbitalIndex % 5) - 2) * 46;
      const depth = (innerRing ? ((orbitalIndex % 4) - 1.5) * 90 : ((orbitalIndex % 6) - 2.5) * 110) + Math.sin(state.graphShuffle + orbitalIndex) * 24;
      return {
        item,
        base: {
          x: Math.cos(angle) * ring,
          y: lift,
          z: Math.sin(angle) * ring + depth,
        },
        orbit: 0.0006 + (orbitalIndex % 7) * 0.00012,
        phase: angle,
        radius: 12 + Number(item.importance || 3) * 3,
      };
    });

  const allowed = new Set(nodes.map((node) => node.item.name));
  const edges = relations
    .filter((rel) => allowed.has(rel.from_entity) && allowed.has(rel.to_entity))
    .map((rel) => ({ ...rel, strength: Number(rel.weight || rel.confidence || 0.3) }));

  state.graphScene = {
    graph,
    focusId: center.id,
    nodes,
    edges,
    camera: 760,
    centerX: 600,
    centerY: 360,
    rotationX: -0.22,
    rotationY: 0.18,
    targetRotationX: -0.22,
    targetRotationY: 0.18,
    dragLocked: false,
    mouseX: 0,
    mouseY: 0,
    tick: 0,
  };
  renderGraphDetail(center, '当前焦点');
  return state.graphScene;
}

function drawGraphFrame(now = 0) {
  const scene = state.graphScene;
  if (!scene) return;
  scene.tick = now;
  const svg = els.graphSvg;
  const width = 1200;
  const height = 720;
  scene.rotationY += (scene.targetRotationY - scene.rotationY) * 0.06;
  scene.rotationX += (scene.targetRotationX - scene.rotationX) * 0.06;

  const projectedNodes = scene.nodes.map((node, index) => {
    const pulse = now * node.orbit + node.phase;
    const drift = node.item.id === scene.focusId
      ? { x: 0, y: Math.sin(now * 0.0016) * 8, z: Math.cos(now * 0.0012) * 12 }
      : {
          x: Math.cos(pulse) * 18,
          y: Math.sin(pulse * 1.4) * 16,
          z: Math.sin(pulse * 0.9) * 24,
        };
    const point = {
      x: node.base.x + drift.x,
      y: node.base.y + drift.y,
      z: node.base.z + drift.z,
    };
    const projected = projectGraphPoint(point, scene);
    return { ...node, point, projected, sortZ: projected.z, order: index };
  });
  const bounds = projectedNodes.reduce((acc, node) => {
    acc.minX = Math.min(acc.minX, node.projected.x - node.radius * 2.4);
    acc.maxX = Math.max(acc.maxX, node.projected.x + node.radius * 2.4);
    acc.minY = Math.min(acc.minY, node.projected.y - node.radius * 2.4);
    acc.maxY = Math.max(acc.maxY, node.projected.y + node.radius * 2.8);
    return acc;
  }, { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity });
  const margin = 68;
  const spanX = Math.max(1, bounds.maxX - bounds.minX);
  const spanY = Math.max(1, bounds.maxY - bounds.minY);
  const fitScale = Math.min(1, (width - margin * 2) / spanX, (height - margin * 2) / spanY);
  const offsetX = width / 2 - ((bounds.minX + bounds.maxX) / 2) * fitScale;
  const offsetY = height / 2 - ((bounds.minY + bounds.maxY) / 2) * fitScale;
  projectedNodes.forEach((node) => {
    node.projected.x = node.projected.x * fitScale + offsetX;
    node.projected.y = node.projected.y * fitScale + offsetY;
    node.projected.scale *= fitScale;
  });
  const lookup = new Map(projectedNodes.map((node) => [node.item.name, node]));
  const drawnEdges = scene.edges
    .map((edge) => {
      const from = lookup.get(edge.from_entity);
      const to = lookup.get(edge.to_entity);
      if (!from || !to) return null;
      return { edge, from, to, sortZ: (from.sortZ + to.sortZ) / 2 };
    })
    .filter(Boolean)
    .sort((a, b) => a.sortZ - b.sortZ);
  projectedNodes.sort((a, b) => a.sortZ - b.sortZ || a.order - b.order);

  svg.replaceChildren();
  svg.setAttribute('viewBox', '0 0 1200 720');

  const defs = svgEl('defs');
  const glow = svgEl('filter', { id: 'graphGlow3d', x: '-120%', y: '-120%', width: '340%', height: '340%' });
  glow.append(svgEl('feDropShadow', { dx: 0, dy: 0, stdDeviation: 10, 'flood-color': '#7dd3fc', 'flood-opacity': 0.65 }));
  defs.append(glow);
  svg.append(defs);

  const starLayer = svgEl('g', { class: 'graph-stars' });
  for (let i = 0; i < 36; i += 1) {
    const star = svgEl('circle', {
      cx: 30 + (i * 97) % width,
      cy: 24 + (i * 53) % height,
      r: i % 5 === 0 ? 1.8 : 1.1,
      class: 'graph-star',
      opacity: 0.14 + (i % 6) * 0.08,
    });
    starLayer.append(star);
  }
  svg.append(starLayer);

  const edgeLayer = svgEl('g', { class: 'graph-edge-layer' });
  drawnEdges.forEach(({ edge, from, to }, edgeIndex) => {
    const intensity = Math.max(0.18, Math.min(1, edge.strength + 0.12));
    const line = svgEl('line', {
      x1: from.projected.x,
      y1: from.projected.y,
      x2: to.projected.x,
      y2: to.projected.y,
      class: (from.item.id === scene.focusId || to.item.id === scene.focusId) ? 'graph-edge graph-edge-hot' : 'graph-edge',
      'stroke-width': (1 + intensity * 4) * ((from.projected.scale + to.projected.scale) / 2),
      opacity: 0.18 + intensity * 0.6,
    });
    edgeLayer.append(line);
    const flow = ((now * 0.00016) + edgeIndex * 0.19) % 1;
    const sparkX = from.projected.x + (to.projected.x - from.projected.x) * flow;
    const sparkY = from.projected.y + (to.projected.y - from.projected.y) * flow;
    const spark = svgEl('circle', {
      cx: sparkX,
      cy: sparkY,
      r: 1.8 + intensity * 2.4,
      class: 'graph-edge-spark',
      opacity: 0.35 + intensity * 0.55,
    });
    edgeLayer.append(spark);
  });
  svg.append(edgeLayer);

  const nodeLayer = svgEl('g', { class: 'graph-node-layer' });
  projectedNodes.forEach((node) => {
    const scale = Math.max(0.45, Math.min(1.9, node.projected.scale * 1.18));
    const group = svgEl('g', {
      class: node.item.id === scene.focusId ? 'graph-node is-center' : 'graph-node',
      transform: 'translate(' + node.projected.x + ' ' + node.projected.y + ') scale(' + scale + ')',
      tabindex: 0,
      'data-id': node.item.id,
      style: 'color:' + nodeColor(node.item.type),
    });
    const halo = svgEl('ellipse', { class: 'graph-node-halo', rx: node.radius + 16, ry: node.radius + 7, fill: nodeColor(node.item.type) });
    const shell = svgEl('circle', { class: 'graph-node-shell', r: node.radius + 4, fill: 'rgba(3, 8, 14, 0.72)' });
    const core = svgEl('circle', { class: 'graph-node-core', r: node.radius, fill: nodeColor(node.item.type) });
    const spec = svgEl('circle', { class: 'graph-node-spec', r: Math.max(4, node.radius * 0.32), cx: -node.radius * 0.28, cy: -node.radius * 0.32 });
    const ring = svgEl('ellipse', { class: 'graph-node-ring', rx: node.radius + 8, ry: Math.max(8, node.radius * 0.45) });
    ring.setAttribute('transform', 'rotate(-18)');
    const text = svgEl('text', { class: 'graph-node-label', y: node.radius + 24 / scale });
    text.textContent = nodeTitle(node.item).slice(0, 18);
    group.append(halo, ring, shell, core, spec, text);
    group.addEventListener('mouseenter', () => renderGraphDetail(node.item, node.item.id === scene.focusId ? '当前焦点' : '关联记忆'));
    group.addEventListener('click', () => {
      scene.focusId = node.item.id;
      renderGraphDetail(node.item, node.item.id === scene.focusId ? '当前焦点' : '关联记忆');
      showGraph(true, node.item.id);
    });
    nodeLayer.append(group);
  });
  svg.append(nodeLayer);

  const focus = projectedNodes.find((node) => node.item.id === scene.focusId) || projectedNodes[0];
  els.graphHint.textContent = projectedNodes.length + ' 个节点 · ' + drawnEdges.length + ' 条联系 · 拖拽旋转 / 滚轮缩放';
  if (focus) {
    const focusPulse = svgEl('circle', {
      cx: focus.projected.x,
      cy: focus.projected.y,
      r: focus.radius * Math.max(1.4, focus.projected.scale * 1.8),
      class: 'graph-focus-pulse',
    });
    svg.append(focusPulse);
  }

  state.graphFrame = requestAnimationFrame(drawGraphFrame);
}

function attachGraphStageMotion() {
  const stage = els.graphSvg.parentElement;
  if (!stage || stage.dataset.motionBound === 'true') return;
  stage.dataset.motionBound = 'true';
  const beginDrag = (clientX, clientY, pointerId = '') => {
    if (!state.graphScene) return;
    stage.dataset.dragging = 'true';
    stage.dataset.pointerId = String(pointerId);
    stage.dataset.startX = String(clientX);
    stage.dataset.startY = String(clientY);
    stage.dataset.baseRotationX = String(state.graphScene.targetRotationX);
    stage.dataset.baseRotationY = String(state.graphScene.targetRotationY);
    state.graphScene.dragLocked = true;
  };
  const updateDrag = (clientX, clientY) => {
    if (!state.graphScene) return;
    if (stage.dataset.dragging === 'true') {
      const dx = clientX - Number(stage.dataset.startX || clientX);
      const dy = clientY - Number(stage.dataset.startY || clientY);
      const baseX = Number(stage.dataset.baseRotationX || -0.22);
      const baseY = Number(stage.dataset.baseRotationY || 0.18);
      state.graphScene.targetRotationY = baseY + dx * 0.008;
      state.graphScene.targetRotationX = Math.max(-1.1, Math.min(0.5, baseX + dy * 0.0045));
      return true;
    }
    return false;
  };
  const endDrag = () => {
    if (!state.graphScene) return;
    stage.dataset.dragging = 'false';
    state.graphScene.dragLocked = false;
  };
  stage.addEventListener('pointerdown', (event) => {
    beginDrag(event.clientX, event.clientY, event.pointerId);
    if (stage.setPointerCapture) stage.setPointerCapture(event.pointerId);
  });
  stage.addEventListener('pointermove', (event) => {
    if (!state.graphScene) return;
    if (updateDrag(event.clientX, event.clientY)) return;
    const rect = stage.getBoundingClientRect();
    const px = (event.clientX - rect.left) / rect.width - 0.5;
    const py = (event.clientY - rect.top) / rect.height - 0.5;
    state.graphScene.targetRotationY = 0.18 + px * 0.9;
    state.graphScene.targetRotationX = -0.22 - py * 0.55;
  });
  stage.addEventListener('pointerup', (event) => {
    endDrag();
    if (stage.releasePointerCapture && stage.dataset.pointerId) {
      stage.releasePointerCapture(Number(stage.dataset.pointerId));
    }
  });
  stage.addEventListener('pointercancel', () => {
    endDrag();
  });
  window.addEventListener('mousemove', (event) => {
    updateDrag(event.clientX, event.clientY);
  });
  window.addEventListener('mouseup', () => {
    if (stage.dataset.dragging === 'true') endDrag();
  });
  stage.addEventListener('wheel', (event) => {
    if (!state.graphScene) return;
    event.preventDefault();
    state.graphScene.camera = Math.max(540, Math.min(1100, state.graphScene.camera + event.deltaY * 0.35));
  }, { passive: false });
  stage.addEventListener('dblclick', () => {
    if (!state.graphScene) return;
    state.graphScene.camera = 760;
    state.graphScene.targetRotationY = 0.18;
    state.graphScene.targetRotationX = -0.22;
  });
  stage.addEventListener('mouseleave', () => {
    if (!state.graphScene || state.graphScene.dragLocked) return;
    state.graphScene.targetRotationY = 0.18;
    state.graphScene.targetRotationX = -0.22;
  });
}

function renderMemoryGraph(graph, focusId) {
  stopGraphAnimation();
  const scene = buildGraphScene(graph, focusId);
  if (!scene) return;
  attachGraphStageMotion();
  drawGraphFrame(performance.now());
}

async function showGraph(forceOpen = false, focusId = state.selected?.id || '') {
  if (forceOpen) els.graphPanel.classList.remove('hidden');
  else els.graphPanel.classList.toggle('hidden');
  if (els.graphPanel.classList.contains('hidden')) {
    stopGraphAnimation();
    return;
  }
  els.graphHint.textContent = '正在构建 3D 记忆场景';
  const graph = await api('/api/graph?limit=80');
  renderMemoryGraph(graph, focusId);
}

async function toggleSettings(forceOpen = null) {
  const shouldOpen = forceOpen === null ? els.settingsOverlay.classList.contains("hidden") : forceOpen;
  els.settingsOverlay.classList.toggle("hidden", !shouldOpen);
  els.settingsOverlay.setAttribute("aria-hidden", String(!shouldOpen));
  if (shouldOpen) {
    fillSettingsForm();
    await loadLogs();
    els.settingAppName.focus();
  } else {
    applyAppearance(state.settings);
  }
}

function markActiveSwatch(color) {
  document.querySelectorAll(".swatch").forEach((button) => {
    button.classList.toggle("active", button.dataset.color.toLowerCase() === String(color).toLowerCase());
  });
}

function applySearchModeUi() {
  document.querySelectorAll("#searchModeMenu button").forEach((button) => {
    button.classList.toggle("active", button.dataset.mode === state.searchMode);
  });
}

function toggleSearchModeMenu(forceOpen = null) {
  const shouldOpen = forceOpen === null ? els.searchModeMenu.classList.contains("hidden") : forceOpen;
  els.searchModeMenu.classList.toggle("hidden", !shouldOpen);
  els.searchModeBtn.setAttribute("aria-expanded", String(shouldOpen));
}

function setSearchVisible(visible) {
  state.searchVisible = visible;
  els.searchPanel.classList.toggle("hidden", !visible);
  els.searchToggleBtn.setAttribute("aria-expanded", String(visible));
  els.searchToggleBtn.title = visible ? "隐藏搜索" : "显示搜索";
  if (visible) {
    setTimeout(() => els.search.focus(), 0);
  } else {
    toggleSearchModeMenu(false);
  }
}

els.relatedList.addEventListener("click", (event) => {
  const item = event.target.closest(".related-item");
  if (!item) return;
  const memory = state.memories.find((entry) => entry.id === item.dataset.id);
  if (memory) selectMemory(memory);
});

els.list.addEventListener("click", (event) => {
  const item = event.target.closest(".memory-item");
  if (!item) return;
  const memory = state.memories.find((entry) => entry.id === item.dataset.id);
  if (memory) selectMemory(memory);
});

els.filters.addEventListener("click", async (event) => {
  const button = event.target.closest("button");
  if (!button) return;
  state.activeType = button.dataset.type || "";
  document.querySelectorAll(".filters button").forEach((item) => item.classList.remove("active"));
  button.classList.add("active");
  await loadMemories();
});

els.searchModeMenu.addEventListener("click", async (event) => {
  const button = event.target.closest("button");
  if (!button) return;
  state.searchMode = button.dataset.mode || "exact";
  applySearchModeUi();
  toggleSearchModeMenu(false);
  if (els.search.value.trim()) await loadMemories();
});

els.form.addEventListener("submit", saveMemory);
els.searchBtn.addEventListener("click", loadMemories);
els.search.addEventListener("keydown", (event) => { if (event.key === "Enter") loadMemories(); });
els.searchToggleBtn.addEventListener("click", () => setSearchVisible(!state.searchVisible));
els.searchModeBtn.addEventListener("click", (event) => {
  event.stopPropagation();
  toggleSearchModeMenu();
});
els.searchActionGroup = document.querySelector("#searchActionGroup");
els.newBtn.addEventListener("click", newMemory);
els.clearBtn.addEventListener("click", newMemory);
els.refreshBtn.addEventListener("click", loadMemories);
els.deleteBtn.addEventListener("click", deleteMemory);
els.rebuildBtn.addEventListener("click", rebuildLinks);
els.graphBtn.addEventListener("click", () => showGraph(true, state.selected?.id || ""));
els.graphFocusBtn.addEventListener("click", () => showGraph(true, state.selected?.id || ""));
els.graphReflowBtn.addEventListener("click", () => { state.graphShuffle += 1; showGraph(true, state.selected?.id || ""); });
els.settingsBtn.addEventListener("click", () => toggleSettings());
els.closeSettingsBtn.addEventListener("click", () => toggleSettings(false));
els.settingsOverlay.addEventListener("click", (event) => { if (event.target === els.settingsOverlay) toggleSettings(false); });
els.settingsForm.addEventListener("submit", saveSettings);
els.resetSettingsBtn.addEventListener("click", resetSettings);
els.reloadLogsBtn.addEventListener("click", loadLogs);
els.importance.addEventListener("input", syncRangeLabels);
els.confidence.addEventListener("input", syncRangeLabels);
els.settingTheme.forEach((input) => input.addEventListener("change", previewAppearance));
els.settingAccentColor.addEventListener("input", () => { markActiveSwatch(els.settingAccentColor.value); previewAppearance(); });
els.accentSwatches.addEventListener("click", (event) => {
  const button = event.target.closest(".swatch");
  if (!button) return;
  els.settingAccentColor.value = button.dataset.color;
  markActiveSwatch(button.dataset.color);
  previewAppearance();
});
systemTheme.addEventListener("change", () => { if ((state.settings.theme || "dark") === "system") applyAppearance(); });
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !els.settingsOverlay.classList.contains("hidden")) toggleSettings(false);
  if (event.key === "Escape" && !els.searchModeMenu.classList.contains("hidden")) toggleSearchModeMenu(false);
});
document.addEventListener("click", (event) => {
  if (!event.target.closest("#searchActionGroup")) toggleSearchModeMenu(false);
});

async function init() {
  await loadSettings();
  applySearchModeUi();
  setSearchVisible(false);
  newMemory();
  await loadMemories();
  if (state.settings.showGraphOnStartup) await showGraph(true, state.selected?.id || "");
}

init().catch((error) => setStatus(error.message));



