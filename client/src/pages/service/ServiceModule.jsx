// client/src/pages/service/ServiceModule.jsx
import React, { useEffect, useMemo, useState } from "react";
import { DragDropContext, Droppable, Draggable } from "@hello-pangea/dnd";
import { FileText, Plus, X } from "lucide-react";
import { Link } from "react-router-dom";
import { api } from "../../api";
import ServiceSheet from "./ServiceSheet.jsx";
import DoorTechnicalPanel from "./DoorTechnicalPanel.jsx";
import { isRpDoor } from "./doorTechnicalModel.js";
import { MarkDealNotClosedModal } from "../../components/DealCommercialOutcomeControls.jsx";
import { organizationIdentity, organizationNames } from "../../utils/organizationIdentity.js";

const emptyDoor = {
  org_id: "",
  org_branch_id: "",
  placa_id: "",
  ref_int: "",
  nro_serie: "",
  nombre: "",
  sector: "",
  marca: "",
  modelo: "",
  dimensiones: "",
  ancho: "",
  alto: "",
  fecha_instalacion: "",
  fecha_ultimo_mantenimiento: "",
  notas: "",
  component_ids: [],
  actuator_ids: [],
};

export default function ServiceModule() {
  const [view, setView] = useState("pipeline"); // pipeline | doors | sheet
  const [stages, setStages] = useState([]);
  const [cases, setCases] = useState([]);
  const [doors, setDoors] = useState([]);
  const [doorSearch, setDoorSearch] = useState("");
  const [actuatorTypes, setActuatorTypes] = useState([]);
  const [equipmentCatalog, setEquipmentCatalog] = useState([]);
  const [equipmentCatalogLoading, setEquipmentCatalogLoading] = useState(false);
  const [equipmentCatalogError, setEquipmentCatalogError] = useState("");
  const [customDoorBrand, setCustomDoorBrand] = useState(false);
  const [orgOptions, setOrgOptions] = useState([]);
  const [cityOptions, setCityOptions] = useState([]);
  const [orgSearch, setOrgSearch] = useState("");
  const [doorBranches, setDoorBranches] = useState([]);
  const [doorBranchLoading, setDoorBranchLoading] = useState(false);
  const [caseBranches, setCaseBranches] = useState([]);
  const [caseBranchLoading, setCaseBranchLoading] = useState(false);
  const [doorBranchDraft, setDoorBranchDraft] = useState({ name: "", address: "", city_id: "" });
  const [caseBranchDraft, setCaseBranchDraft] = useState({ name: "", address: "", city_id: "" });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [showDoorModal, setShowDoorModal] = useState(false);
  const [doorForm, setDoorForm] = useState(emptyDoor);
  const [doorSheet, setDoorSheet] = useState({});
  const [doorAttachments, setDoorAttachments] = useState([]);
  const [pendingDoorPdf, setPendingDoorPdf] = useState(null);
  const [pendingDoorPhotos, setPendingDoorPhotos] = useState([]);
  const [doorSaving, setDoorSaving] = useState(false);
  const [editingDoorId, setEditingDoorId] = useState(null);
  const [doorCodePrefix, setDoorCodePrefix] = useState("");
  const [doorCodeOrgId, setDoorCodeOrgId] = useState(null);
  const [doorCodeBranchId, setDoorCodeBranchId] = useState(null);
  const [doorNextNumber, setDoorNextNumber] = useState(1);
  const [doorCodeLocked, setDoorCodeLocked] = useState(false);
  const [doorCodeLoading, setDoorCodeLoading] = useState(false);
  const [doorCodeError, setDoorCodeError] = useState("");
  const [doorModalVariant, setDoorModalVariant] = useState("center"); // center | side
  const [activeModal, setActiveModal] = useState(null); // "case" | "door" | null
  const [selectedClient, setSelectedClient] = useState(null);
  const [clientDoorsOpen, setClientDoorsOpen] = useState(false);
  const [pendingStageMove, setPendingStageMove] = useState(null);
  const [stageMoveSaving, setStageMoveSaving] = useState(false);
  const [outcomeMenu, setOutcomeMenu] = useState(null);
  const [caseToClose, setCaseToClose] = useState(null);

  const [showCaseModal, setShowCaseModal] = useState(false);
  const [caseForm, setCaseForm] = useState({
    title: "",
    org_label: "",
    org_id: "",
    door_ids: [],
    org_branch_id: "",
    scheduled_date: "",
  });

  useEffect(() => {
    (async () => {
      setLoading(true);
      setError("");
      try {
        const [st, cs, dr, acts, orgs, cities] = await Promise.all([
          api.get("/service/stages"),
          api.get("/service/cases"),
          api.get("/service/doors"),
          api.get("/service/actuator-types"),
          api.get("/organizations"),
          api.get("/cities"),
        ]);
        setStages(st.data || []);
        setCases(cs.data || []);
        setDoors(dr.data || []);
        setActuatorTypes(acts.data || []);
        setOrgOptions(Array.isArray(orgs.data) ? orgs.data : []);
        setCityOptions(Array.isArray(cities.data) ? cities.data : []);
      } catch (e) {
        console.error(e);
        setError("No se pudo cargar Service.");
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  useEffect(() => {
    if (!showDoorModal) return;
    let live = true;
    setEquipmentCatalogLoading(true);
    setEquipmentCatalogError("");
    api.get("/catalog/items", { params: { active: 1, type: "PRODUCTO", limit: 1000 } })
      .then(({ data }) => {
        if (live) setEquipmentCatalog(Array.isArray(data) ? data : []);
      })
      .catch(() => {
        if (live) setEquipmentCatalogError("No se pudo cargar el catálogo de productos.");
      })
      .finally(() => {
        if (live) setEquipmentCatalogLoading(false);
      });
    return () => { live = false; };
  }, [showDoorModal]);

  const equipmentBrands = useMemo(() => [...new Set(
    equipmentCatalog.map((item) => String(item.brand || "").trim()).filter(Boolean)
  )].sort((a, b) => a.localeCompare(b, "es")), [equipmentCatalog]);

  const catalogBrand = equipmentBrands.find(
    (brand) => brand.toLocaleLowerCase() === String(doorForm.marca || "").trim().toLocaleLowerCase()
  );
  const equipmentModels = useMemo(() => [...new Set(
    equipmentCatalog
      .filter((item) => String(item.brand || "").trim().toLocaleLowerCase() === String(doorForm.marca || "").trim().toLocaleLowerCase())
      .map((item) => String(item.name || "").trim())
      .filter(Boolean)
  )].sort((a, b) => a.localeCompare(b, "es")), [equipmentCatalog, doorForm.marca]);

  useEffect(() => {
    const orgId = Number(doorForm.org_id || 0);
    if (!orgId) {
      setDoorBranches([]);
      return;
    }
    let live = true;
    (async () => {
      setDoorBranchLoading(true);
      try {
        const { data } = await api.get(`/organizations/${orgId}/branches`);
        if (live) setDoorBranches(Array.isArray(data) ? data : []);
      } catch (_) {
        if (live) setDoorBranches([]);
      } finally {
        if (live) setDoorBranchLoading(false);
      }
    })();
    return () => {
      live = false;
    };
  }, [doorForm.org_id]);

  useEffect(() => {
    if (!showDoorModal || editingDoorId) return;
    const orgId = Number(doorForm.org_id || 0);
    if (!orgId) {
      setDoorCodePrefix("");
      setDoorCodeOrgId(null);
      setDoorCodeBranchId(null);
      setDoorNextNumber(1);
      setDoorCodeLocked(false);
      setDoorCodeError("");
      return;
    }
    let live = true;
    setDoorCodePrefix("");
    setDoorCodeOrgId(null);
    setDoorCodeBranchId(null);
    setDoorCodeLoading(true);
    setDoorCodeError("");
    api.get("/service/doors/code-preview", { params: { org_id: orgId, org_branch_id: doorForm.org_branch_id || undefined } })
      .then(({ data }) => {
        if (!live) return;
        setDoorCodePrefix(data.prefix || "");
        setDoorCodeOrgId(orgId);
        setDoorCodeBranchId(data.org_branch_id || null);
        setDoorNextNumber(Number(data.next_number) || 1);
        setDoorCodeLocked(Boolean(data.prefix_locked));
        if (!data.prefix_available) setDoorCodeError("El código de esta sucursal coincide con otra. Revisá su nombre.");
      })
      .catch((error) => {
        if (live) setDoorCodeError(error?.response?.data?.error || "No se pudo cargar el Código ATM.");
      })
      .finally(() => {
        if (live) setDoorCodeLoading(false);
      });
    return () => { live = false; };
  }, [doorForm.org_id, doorForm.org_branch_id, editingDoorId, showDoorModal]);

  useEffect(() => {
    const orgId = Number(caseForm.org_id || 0);
    if (!orgId) {
      setCaseBranches([]);
      return;
    }
    let live = true;
    (async () => {
      setCaseBranchLoading(true);
      try {
        const { data } = await api.get(`/organizations/${orgId}/branches`);
        if (live) setCaseBranches(Array.isArray(data) ? data : []);
      } catch (_) {
        if (live) setCaseBranches([]);
      } finally {
        if (live) setCaseBranchLoading(false);
      }
    })();
    return () => {
      live = false;
    };
  }, [caseForm.org_id]);

  const doorLabel = (d) => {
    const parts = [
      d.placa_id ? `Placa ${d.placa_id}` : null,
      d.nombre || d.modelo || "Equipo",
      d.org_branch_name ? `Sucursal ${d.org_branch_name}` : "Sin sucursal",
      d.sector || null,
    ].filter(Boolean);
    return parts.join(" · ");
  };

  async function createBranchFor(kind) {
    const isDoor = kind === "door";
    const orgId = Number(isDoor ? doorForm.org_id : (caseForm.org_id || 0));
    if (!orgId) return alert("Selecciona primero una organizacion");
    const draft = isDoor ? doorBranchDraft : caseBranchDraft;
    const name = String(draft.name || "").trim();
    const address = String(draft.address || "").trim();
    const selectedOrg = orgOptions.find((org) => String(org.id) === String(orgId));
    const cityId = String(draft.city_id || selectedOrg?.city_id || "").trim();
    if (!name && !address) return alert("Carga nombre o direccion de la sucursal");
    if (!cityId) return alert("Selecciona la ciudad de la sucursal");
    try {
      const { data: created } = await api.post(`/organizations/${orgId}/branches`, {
        name,
        address,
        city_id: Number(cityId),
        country: "Paraguay",
      });
      const createdId = String(created?.id || "");
      const { data: refreshed } = await api.get(`/organizations/${orgId}/branches`);
      const nextBranches = Array.isArray(refreshed) ? refreshed : (created ? [created] : []);
      if (isDoor) {
        setDoorBranches(nextBranches);
        setDoorForm((prev) => ({ ...prev, org_branch_id: createdId }));
        setDoorBranchDraft({ name: "", address: "", city_id: "" });
      } else {
        setCaseBranches(nextBranches);
        setCaseForm((prev) => ({ ...prev, org_branch_id: createdId, door_ids: [] }));
        setDoorForm((prev) => (
          String(prev.org_id || "") === String(orgId) ? { ...prev, org_branch_id: createdId } : prev
        ));
        setCaseBranchDraft({ name: "", address: "", city_id: "" });
      }
    } catch (e) {
      alert(e.response?.data?.error || "No se pudo crear la sucursal");
    }
  }

  function renderBranchQuickCreatePanel(kind) {
    const isDoor = kind === "door";
    const orgId = isDoor ? doorForm.org_id : caseForm.org_id;
    const draft = isDoor ? doorBranchDraft : caseBranchDraft;
    const setDraft = isDoor ? setDoorBranchDraft : setCaseBranchDraft;
    const selectedOrg = orgOptions.find((org) => String(org.id) === String(orgId));
    const selectedCityId = String(draft.city_id || selectedOrg?.city_id || "");
    return (
      <aside className="atm-form-branch pointer-events-auto w-full max-w-sm rounded-xl border bg-white p-4 shadow-xl">
        <div className="text-sm font-semibold text-slate-900">Crear sucursal rápida</div>
        <div className="mt-1 text-xs text-slate-500">Se guarda en la organización seleccionada y queda asignada automáticamente.</div>
        <div className="mt-4 space-y-3">
          <label className="block text-sm">
            <span className="mb-1 block text-xs text-slate-500">Nombre de sucursal</span>
            <input
              className="w-full rounded border px-3 py-2 text-sm"
              placeholder="Ej: Sucursal Centro"
              value={draft.name}
              onChange={(e) => setDraft((prev) => ({ ...prev, name: e.target.value }))}
              disabled={!orgId}
            />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block text-xs text-slate-500">Dirección</span>
            <input
              className="w-full rounded border px-3 py-2 text-sm"
              placeholder="Dirección de la sucursal"
              value={draft.address}
              onChange={(e) => setDraft((prev) => ({ ...prev, address: e.target.value }))}
              disabled={!orgId}
            />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block text-xs text-slate-500">Ciudad</span>
            <select
              className="w-full rounded border bg-white px-3 py-2 text-sm"
              value={selectedCityId}
              onChange={(e) => setDraft((prev) => ({ ...prev, city_id: e.target.value }))}
              disabled={!orgId}
              required
            >
              <option value="">Seleccionar ciudad</option>
              {cityOptions.map((city) => (
                <option key={city.id} value={city.id}>
                  {city.name}{city.department ? ` - ${city.department}` : ""}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="atm-form-submit w-full rounded px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
            onClick={() => createBranchFor(kind)}
            disabled={!orgId}
          >
            + Crear y seleccionar
          </button>
          {!orgId ? <p className="text-xs text-amber-700">Selecciona una organización para crear la sucursal.</p> : null}
        </div>
      </aside>
    );
  }

  const grouped = useMemo(() => {
    const g = Object.fromEntries(stages.map((s) => [s.id, []]));
    for (const c of cases) {
      if (!g[c.stage_id]) g[c.stage_id] = [];
      g[c.stage_id].push(c);
    }
    return g;
  }, [stages, cases]);

  const filteredOrgs = useMemo(() => {
    const q = String(orgSearch || "").toLowerCase();
    if (!q) return orgOptions;
    return orgOptions.filter((o) => {
      const name = String(o.name || "").toLowerCase();
      const ruc = String(o.ruc || "").toLowerCase();
      return name.includes(q) || String(o.razon_social || "").toLowerCase().includes(q) || ruc.includes(q);
    });
  }, [orgOptions, orgSearch]);

  const filteredDoors = useMemo(() => {
    const q = String(doorSearch || "").toLowerCase().trim();
    if (!q) return doors;
    return doors.filter((d) => {
      const placa = String(d.placa_id || "").toLowerCase();
      const refInt = String(d.ref_int || "").toLowerCase();
      const nroSerie = String(d.nro_serie || "").toLowerCase();
      const sector = String(d.sector || "").toLowerCase();
      const nombre = String(d.nombre || "").toLowerCase();
      const orgName = String(d.org_name || "").toLowerCase();
      const orgBranch = String(d.org_branch_name || "").toLowerCase();
      const orgId = String(d.org_id || "").toLowerCase();
      const modelo = String(d.modelo || "").toLowerCase();
      const marca = String(d.marca || "").toLowerCase();
      return (
        placa.includes(q) ||
        refInt.includes(q) ||
        nroSerie.includes(q) ||
        sector.includes(q) ||
        nombre.includes(q) ||
        orgName.includes(q) ||
        orgBranch.includes(q) ||
        orgId.includes(q) ||
        modelo.includes(q) ||
        marca.includes(q)
      );
    });
  }, [doors, doorSearch]);

  const groupedDoorsByOrg = useMemo(() => {
    const map = new Map();
    for (const d of filteredDoors) {
      const key = String(d.org_id || "");
      if (!map.has(key)) {
        map.set(key, {
          org_id: d.org_id,
          org_name: d.org_name || `Org ${d.org_id || "-"}`,
          org_ruc: d.org_ruc || "",
          doors: [],
        });
      }
      map.get(key).doors.push(d);
    }
    return Array.from(map.values()).sort((a, b) =>
      String(a.org_name || "").localeCompare(String(b.org_name || ""), "es")
    );
  }, [filteredDoors]);

  function openClientDoors(client) {
    setSelectedClient(client);
    setClientDoorsOpen(true);
  }

  const caseDoors = useMemo(() => {
    if (!caseForm.org_id) return [];
    return doors.filter((d) => {
      if (String(d.org_id) !== String(caseForm.org_id)) return false;
      if (!caseForm.org_branch_id) return !d.org_branch_id;
      return !d.org_branch_id || String(d.org_branch_id) === String(caseForm.org_branch_id);
    }).sort((a, b) => Number(a.id) - Number(b.id));
  }, [doors, caseForm.org_id, caseForm.org_branch_id]);

  const selectedDoors = useMemo(() => {
    const ids = new Set((caseForm.door_ids || []).map((x) => String(x)));
    return caseDoors.filter((d) => ids.has(String(d.id)));
  }, [caseForm.door_ids, caseDoors]);

  async function onDragEnd(result) {
    const { destination, source, draggableId } = result;
    if (!destination) return;
    if (destination.droppableId === source.droppableId) return;
    const id = Number(draggableId);
    const stage_id = Number(destination.droppableId);
    setPendingStageMove({ id, stage_id });
  }

  async function confirmStageMove() {
    if (!pendingStageMove) return;
    try {
      setStageMoveSaving(true);
      await api.patch(`/service/cases/${pendingStageMove.id}/stage`, {
        stage_id: pendingStageMove.stage_id,
      });
      setCases((prev) =>
        prev.map((c) =>
          c.id === pendingStageMove.id ? { ...c, stage_id: pendingStageMove.stage_id } : c
        )
      );
      setPendingStageMove(null);
    } finally {
      setStageMoveSaving(false);
    }
  }

  function cancelStageMove() {
    if (stageMoveSaving) return;
    setPendingStageMove(null);
  }

  function toggleId(list, id) {
    return list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
  }

  function resetDoorTechnical() {
    setDoorSheet({});
    setDoorAttachments([]);
    setPendingDoorPdf(null);
    setPendingDoorPhotos([]);
  }

  async function uploadDoorAttachment(doorId, kind, file) {
    const form = new FormData();
    form.append("kind", kind);
    form.append("file", file);
    await api.post(`/service/doors/${doorId}/technical/attachments`, form);
  }

  async function removeDoorAttachment(attachment) {
    if (!editingDoorId || !window.confirm(`¿Quitar ${attachment.original_name}?`)) return;
    try {
      await api.delete(`/service/doors/${editingDoorId}/technical/attachments/${attachment.id}`);
      setDoorAttachments((current) => current.filter((item) => item.id !== attachment.id));
    } catch (error) {
      alert(error?.response?.data?.error || "No se pudo quitar el adjunto");
    }
  }

  async function clearDoorSheet() {
    if (!window.confirm("¿Borrar los datos escritos de la ficha RP?")) return;
    try {
      if (editingDoorId) await api.delete(`/service/doors/${editingDoorId}/technical`);
      setDoorSheet({});
    } catch (error) {
      alert(error?.response?.data?.error || "No se pudo borrar la ficha escrita");
    }
  }

  async function saveDoor() {
    if (doorSaving) return;
    let createdId = null;
    let createdCode = "";
    try {
      const dims =
        doorForm.ancho && doorForm.alto
          ? `${doorForm.ancho} x ${doorForm.alto}`
          : doorForm.dimensiones || "";
      const payload = {
        ...doorForm,
        code_prefix: doorCodePrefix,
        org_branch_id: doorForm.org_branch_id || caseForm.org_branch_id || "",
        dimensiones: dims,
      };
      if (!payload.org_id || !payload.placa_id) {
        alert("Organización y Placa O.S. son obligatorias");
        return;
      }
      if (!String(payload.marca || "").trim()) {
        alert("Seleccioná o escribí la marca del equipo");
        return;
      }
      if (!editingDoorId && (doorCodeLoading || doorCodeError || doorCodeOrgId !== Number(payload.org_id) ||
        (payload.org_branch_id && Number(payload.org_branch_id) !== Number(doorCodeBranchId)) || !/^[A-Z]{3,4}$/.test(doorCodePrefix))) {
        alert(doorCodeError || "Seleccioná organización y sucursal para preparar el Código ATM");
        return;
      }
      if (Object.keys(doorSheet).length && !isRpDoor(payload.modelo)) {
        alert("La ficha escrita RP solo corresponde a modelos RP");
        return;
      }
      if (pendingDoorPdf && pendingDoorPdf.size > 10 * 1024 * 1024) return alert("El PDF no puede superar 10 MB");
      if (pendingDoorPhotos.some((file) => file.size > 5 * 1024 * 1024)) return alert("Cada foto debe pesar hasta 5 MB");
      setDoorSaving(true);
      if (editingDoorId) {
        await api.put(`/service/doors/${editingDoorId}`, payload);
      } else {
        const res = await api.post("/service/doors", payload);
        createdId = res?.data?.id || null;
        createdCode = res?.data?.ref_int || "";
      }
      const savedDoorId = createdId || editingDoorId;
      if (Object.keys(doorSheet).length) {
        await api.put(`/service/doors/${savedDoorId}/technical`, { type: "RP", data: doorSheet });
      }
      if (pendingDoorPdf) {
        await uploadDoorAttachment(savedDoorId, "technical_sheet", pendingDoorPdf);
        setPendingDoorPdf(null);
      }
      for (const photo of pendingDoorPhotos) {
        await uploadDoorAttachment(savedDoorId, "photo", photo);
        setPendingDoorPhotos((current) => current.filter((item) => item !== photo));
      }
      const { data } = await api.get("/service/doors");
      setDoors(data || []);
      setShowDoorModal(false);
      setDoorForm(emptyDoor);
      resetDoorTechnical();
      setEditingDoorId(null);
      if (showCaseModal && createdId && String(payload.org_id) === String(caseForm.org_id)) {
        setCaseForm((prev) => ({
          ...prev,
          org_branch_id: prev.org_branch_id || payload.org_branch_id || "",
          door_ids: Array.from(new Set([...(prev.door_ids || []), createdId])),
        }));
      }
    } catch (e) {
      if (createdId) {
        setEditingDoorId(createdId);
        setDoorForm((current) => ({ ...current, ref_int: createdCode || current.ref_int }));
      }
      if (createdId || editingDoorId) {
        const { data } = await api.get(`/service/doors/${createdId || editingDoorId}/technical`).catch(() => ({ data: null }));
        setDoorAttachments(data?.attachments || []);
      }
      alert(`${createdId ? "El equipo se creó, pero faltó guardar parte de la ficha o los adjuntos. Volvé a guardar. " : ""}${e?.response?.data?.error || "No se pudo guardar el equipo"}`);
    } finally {
      setDoorSaving(false);
    }
  }

  async function openEditDoor(doorId) {
    try {
      const { data } = await api.get(`/service/doors/${doorId}`);
      const door = data?.door || {};
      const comps = Array.isArray(data?.components) ? data.components.map((c) => c.id) : [];
      const acts = Array.isArray(data?.actuators) ? data.actuators.map((a) => a.id) : [];
      const dims = String(door.dimensiones || "");
      let ancho = "";
      let alto = "";
      if (dims.includes("x")) {
        const parts = dims.split("x").map((p) => p.trim());
        ancho = parts[0] || "";
        alto = parts[1] || "";
      }
      setDoorForm({
        org_id: door.org_id || "",
        org_branch_id: door.org_branch_id || "",
        placa_id: door.placa_id || "",
        ref_int: door.ref_int || "",
        nro_serie: door.nro_serie || "",
        nombre: door.nombre || "",
        sector: door.sector || "",
        marca: door.marca || "Rayflex",
        modelo: door.modelo || "",
        dimensiones: door.dimensiones || "",
        ancho,
        alto,
        fecha_instalacion: door.fecha_instalacion?.slice(0, 10) || "",
        fecha_ultimo_mantenimiento: door.fecha_ultimo_mantenimiento?.slice(0, 10) || "",
        notas: door.notas || "",
        component_ids: comps,
        actuator_ids: acts,
      });
      setCustomDoorBrand(false);
      try {
        const { data: technical } = await api.get(`/service/doors/${doorId}/technical`);
        setDoorSheet(technical?.sheet?.data || {});
        setDoorAttachments(technical?.attachments || []);
      } catch {
        resetDoorTechnical();
      }
      setPendingDoorPdf(null);
      setPendingDoorPhotos([]);
      const orgMatch = orgOptions.find((o) => String(o.id) === String(door.org_id));
      if (orgMatch) {
        setOrgSearch(organizationIdentity(orgMatch));
      } else {
        setOrgSearch("");
      }
      setEditingDoorId(doorId);
      setDoorModalVariant("center");
      setActiveModal("door");
      setShowDoorModal(true);
    } catch (e) {
      alert("No se pudo cargar el equipo");
    }
  }

  async function createCase() {
    try {
      if (!caseForm.title) return alert("Selecciona el tipo de servicio o mantenimiento");
      if (!caseForm.org_branch_id) return alert("Selecciona una sucursal para el servicio");
      if (!caseForm.door_ids?.length) return alert("Selecciona al menos un equipo");
      await api.post("/service/cases", {
        title: caseForm.title.trim(),
        door_ids: caseForm.door_ids,
        org_branch_id: caseForm.org_branch_id,
        scheduled_date: caseForm.scheduled_date,
      });
      const { data } = await api.get("/service/cases");
      setCases(data || []);
      setShowCaseModal(false);
      setCaseForm({ title: "", org_label: "", org_id: "", org_branch_id: "", door_ids: [], scheduled_date: "" });
    } catch (e) {
      alert(e?.response?.data?.error || "No se pudo crear el servicio");
    }
  }

  if (loading) return <div className="text-sm text-slate-500">Cargando...</div>;

  return (
    <div className="atm-pipeline atm-service-module space-y-4">
      <div className="atm-page-heading">
        <div>
          <h1 className="atm-pipeline-title">Servicio y Mantenimiento</h1>
          <p className="atm-page-subtitle">Operaciones de servicio</p>
        </div>
        <button
          className="atm-primary atm-new-operation"
          onClick={() => {
            setActiveModal("case");
            setShowCaseModal(true);
          }}
        >
          <Plus size={18} aria-hidden="true" /> Nuevo servicio
        </button>
      </div>
      <div className="atm-view-tabs atm-service-tabs">
          <div role="group" aria-label="Vista de servicio" className="inline-flex">
            <button
              className="px-3 py-1.5 text-sm"
              aria-pressed={view === "pipeline"}
              onClick={() => setView("pipeline")}
            >
              Embudo
            </button>
            <button
              className="px-3 py-1.5 text-sm"
              aria-pressed={view === "doors"}
              onClick={() => setView("doors")}
            >
              Equipos
            </button>
            <button
              className="px-3 py-1.5 text-sm"
              aria-pressed={view === "sheet"}
              onClick={() => setView("sheet")}
            >
              Planilla
            </button>
          </div>
      </div>
      <div className="atm-service-actions">
          <button
            className="atm-secondary inline-flex items-center gap-2 rounded-md px-3 py-2 text-sm"
            onClick={() => {
              setEditingDoorId(null);
              setDoorForm(emptyDoor);
              resetDoorTechnical();
              setCustomDoorBrand(false);
              setDoorModalVariant("center");
              setActiveModal("door");
              setShowDoorModal(true);
            }}
          >
            <Plus size={16} aria-hidden="true" /> Nuevo equipo
          </button>
      </div>

      {error && <div className="text-sm text-red-600">{error}</div>}

      {view === "pipeline" && (
        <>
          {pendingStageMove && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
              <div className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl">
                <div className="text-lg font-semibold text-slate-800">
                  Estas seguro que quiere mover de etapa?
                </div>
                <div className="mt-1 text-sm text-slate-500">
                  Confirma para mover el servicio a la nueva etapa.
                </div>
                <div className="mt-4 flex justify-end gap-2">
                  <button
                    className="px-4 py-2 text-sm rounded border border-slate-200 hover:bg-slate-50"
                    onClick={cancelStageMove}
                    disabled={stageMoveSaving}
                  >
                    No
                  </button>
                  <button
                    className="px-4 py-2 text-sm rounded bg-slate-900 text-white hover:bg-slate-800"
                    onClick={confirmStageMove}
                    disabled={stageMoveSaving}
                  >
                    {stageMoveSaving ? "Moviendo..." : "Si"}
                  </button>
                </div>
              </div>
            </div>
          )}
          <DragDropContext onDragEnd={onDragEnd}>
            <div className="atm-board">
              {stages.map((stage) => (
                <Droppable droppableId={String(stage.id)} key={stage.id}>
                  {(provided) => (
                    <div
                      ref={provided.innerRef}
                      {...provided.droppableProps}
                      className="atm-column"
                    >
                    <div className="atm-column-header">
                      <div className="atm-stage-headline">
                        <span className="atm-stage-name">{stage.name}</span>
                        <span className="atm-count text-xs rounded px-2 py-0.5">
                          {grouped[stage.id]?.length || 0}
                        </span>
                      </div>
                      {(() => {
                        const items = grouped[stage.id] || [];
                        const sums = items.reduce(
                          (acc, c) => {
                            if (typeof c.profit_total_display !== "number") return acc;
                            const curr = String(c.profit_total_currency || "USD").toUpperCase();
                            const label = curr === "PYG" || curr === "GS" ? "Gs" : "USD";
                            acc[label] = (acc[label] || 0) + Number(c.profit_total_display || 0);
                            return acc;
                          },
                          {}
                        );
                        const labels = Object.keys(sums);
                        if (labels.length === 0) return null;
                        return (
                          <div className="atm-stage-profit-list flex flex-wrap gap-1">
                            {labels.map((label) => {
                              const decimals = label === "Gs" ? 0 : 2;
                              const val = Number(sums[label] || 0);
                              return (
                                <span key={label} className="atm-profit text-xs">
                                  {`Profit ${label} ${val.toLocaleString("es-ES", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}`}
                                </span>
                              );
                            })}
                          </div>
                        );
                      })()}
                    </div>

                    <div className="space-y-2">
                      {(grouped[stage.id] || []).map((c, idx) => {
                      const createdDays = c.created_at
                        ? Math.floor((Date.now() - new Date(c.created_at).getTime()) / 86400000)
                        : null;

                      return (
                        <Draggable draggableId={String(c.id)} index={idx} key={c.id}>
                          {(provided) => (
                            <Link
                              ref={provided.innerRef}
                              {...provided.draggableProps}
                              {...provided.dragHandleProps}
                              to={`/service/cases/${c.id}`}
                              target="_blank"
                              rel="noreferrer"
                              onClick={(event) => event.preventDefault()}
                              onDoubleClickCapture={(event) => {
                                event.preventDefault();
                                event.stopPropagation();
                                window.open(event.currentTarget.href, "_blank", "noopener,noreferrer");
                              }}
                              onContextMenu={(event) => {
                                event.preventDefault();
                                setOutcomeMenu({ serviceCase: c, x: event.clientX, y: event.clientY });
                              }}
                              className="atm-deal-card block border p-3 bg-white transition cursor-pointer dark:bg-slate-900 dark:border-slate-800"
                            >
                              <div
                                className="text-sm font-semibold leading-snug break-words"
                                title={[c.reference || `#${c.id}`, c.title].filter(Boolean).join(" - ")}
                              >
                                {c.title || c.reference || `#${c.id}`}
                              </div>
                              <div className="atm-card-client text-xs text-slate-600 truncate" title={[organizationNames(c), c.placa_id].filter(Boolean).join(' · ')}>{organizationNames(c) || "-"}</div>
                              {c.reference && <div className="text-[11px] text-slate-500 mt-1">{c.reference}</div>}
                              {c.door_count <= 1 && c.placa_id && <div className="text-[11px] text-slate-500 truncate" title={c.placa_id}>Equipo: {c.placa_id}</div>}
                              <div className="flex items-center gap-2 flex-wrap mt-2">
                                {typeof c.profit_total_display === "number" && (
                                  <span className="atm-card-profit text-xs">
                                    {(() => {
                                      const curr = String(c.profit_total_currency || "USD").toUpperCase();
                                      const label = curr === "PYG" || curr === "GS" ? "Gs" : "USD";
                                      const decimals = label === "Gs" ? 0 : 2;
                                      const val = Number(c.profit_total_display || 0);
                                      return <><small>Profit {label}</small><strong>{val.toLocaleString("es-ES", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}</strong></>;
                                    })()}
                                  </span>
                                )}

                                {c.door_count > 1 && (
                                  <span className="text-xs bg-slate-100 rounded px-2 py-0.5">
                                    {c.door_count} equipos
                                  </span>
                                )}
                                <span className="text-xs bg-slate-100 rounded px-2 py-0.5">
                                  {c.modelo || "Sin modelo"}
                                </span>
                                {typeof createdDays === "number" && (
                                  <span className="text-xs bg-slate-100 rounded px-2 py-0.5">
                                    hace {createdDays} d
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-slate-500 mt-1">
                                Ult. mant: {c.fecha_ultimo_mantenimiento?.slice(0, 10) || "-"}
                              </div>
                              <div className="text-[11px] text-slate-500">
                                Programado: {c.scheduled_date?.slice(0, 10) || "-"}
                              </div>
                            </Link>
                          )}
                        </Draggable>
                      );
                      })}
                      {!grouped[stage.id]?.length && <div className="atm-empty-stage"><FileText size={27} strokeWidth={1.4} aria-hidden="true" /><span>No hay servicios<br />en esta etapa</span></div>}
                      {provided.placeholder}
                    </div>
                    </div>
                  )}
                </Droppable>
              ))}
            </div>
          </DragDropContext>
        </>
      )}

      {view === "doors" && (
        <div className="atm-service-content atm-service-equipment space-y-3">
          <div className="atm-service-content-head">
            <div><h2>Equipos</h2><p>Equipos registrados por cliente</p></div>
          </div>
          <div className="atm-service-toolbar flex items-center gap-2">
            <input
              className="atm-service-search border rounded px-3 py-2 w-full max-w-md"
              placeholder="Buscar por placa, nombre, serie, sector, organizacion o modelo"
              value={doorSearch}
              onChange={(e) => setDoorSearch(e.target.value)}
            />
            <span className="atm-service-count">{groupedDoorsByOrg.length} clientes</span>
          </div>
          <div className="atm-service-table-wrap bg-white border rounded-lg overflow-auto">
            <table className="min-w-full text-sm">
              <thead className="bg-slate-100 text-slate-600">
                <tr>
                  <th className="text-left px-3 py-2">Cliente</th>
                  <th className="text-left px-3 py-2">RUC</th>
                  <th className="text-left px-3 py-2">Equipos</th>
                  <th className="text-left px-3 py-2">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {groupedDoorsByOrg.map((g) => (
                  <tr key={g.org_id || g.org_name} className="border-t">
                    <td className="px-3 py-2">
                      <button
                        type="button"
                        className="atm-service-link"
                        onClick={() => openClientDoors(g)}
                      >
                        {g.org_name || g.org_id || "Sin cliente"}
                      </button>
                    </td>
                    <td className="px-3 py-2">{g.org_ruc || "---"}</td>
                    <td className="px-3 py-2">{g.doors.length}</td>
                    <td className="px-3 py-2 space-x-2">
                      <button
                        type="button"
                        className="text-emerald-700 underline"
                        onClick={() => openClientDoors(g)}
                      >
                        Ver equipos
                      </button>
                    </td>
                  </tr>
                ))}
                {groupedDoorsByOrg.length === 0 && (
                  <tr>
                    <td colSpan={4} className="px-3 py-4 text-center text-slate-500">
                      Sin equipos registrados.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}


      {view === "sheet" && (
        <ServiceSheet />
      )}

      {outcomeMenu && (
        <div className="fixed inset-0 z-[90]" onMouseDown={() => setOutcomeMenu(null)}>
          <div
            role="menu"
            className="fixed min-w-52 rounded-md border bg-white p-1 shadow-xl"
            style={{ left: Math.min(outcomeMenu.x, window.innerWidth - 220), top: Math.min(outcomeMenu.y, window.innerHeight - 55) }}
            onMouseDown={(event) => event.stopPropagation()}
          >
            <button type="button" className="w-full rounded px-3 py-2 text-left text-sm text-red-700 hover:bg-red-50" onClick={() => {
              setCaseToClose(outcomeMenu.serviceCase);
              setOutcomeMenu(null);
            }}>Marcar como no cerrada</button>
          </div>
        </div>
      )}
      <MarkDealNotClosedModal
        deal={caseToClose}
        endpoint={caseToClose ? `/service/cases/${caseToClose.id}/mark-not-closed` : undefined}
        recordLabel="el servicio"
        onClose={() => setCaseToClose(null)}
        onSaved={() => setCases((current) => current.filter((item) => item.id !== caseToClose.id))}
      />

      {clientDoorsOpen && selectedClient && (
        <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50">
          <div className="bg-white rounded-xl w-full max-w-4xl p-4">
            <div className="flex items-center justify-between mb-3">
              <div>
                <div className="text-lg font-semibold">{selectedClient.org_name || "Cliente"}</div>
                <div className="text-xs text-slate-500">
                  {selectedClient.org_ruc ? `RUC ${selectedClient.org_ruc} · ` : ""}{selectedClient.doors.length} equipos
                </div>
              </div>
              <button
                type="button"
                className="text-sm px-3 py-1.5 rounded border"
                onClick={() => setClientDoorsOpen(false)}
              >
                Cerrar
              </button>
            </div>
            <div className="bg-white border rounded-lg overflow-auto">
              <table className="min-w-full text-sm">
                <thead className="bg-slate-100 text-slate-600">
                  <tr>
                    <th className="text-left px-3 py-2">Nombre</th>
                    <th className="text-left px-3 py-2">Placa O.S.</th>
                    <th className="text-left px-3 py-2">Código ATM</th>
                    <th className="text-left px-3 py-2">Nro. Serie</th>
                    <th className="text-left px-3 py-2">Sector</th>
                    <th className="text-left px-3 py-2">Sucursal</th>
                    <th className="text-left px-3 py-2">Marca</th>
                    <th className="text-left px-3 py-2">Modelo</th>
                    <th className="text-left px-3 py-2">Ult. mantenimiento</th>
                    <th className="text-left px-3 py-2">Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {selectedClient.doors.map((d) => (
                    <tr key={d.id} className="border-t">
                      <td className="px-3 py-2">{d.nombre || "---"}</td>
                      <td className="px-3 py-2">{d.placa_id}</td>
                      <td className="px-3 py-2">{d.ref_int || "---"}</td>
                      <td className="px-3 py-2">{d.nro_serie || "---"}</td>
                      <td className="px-3 py-2">{d.sector || "---"}</td>
                      <td className="px-3 py-2">{d.org_branch_name || "Sin sucursal"}</td>
                      <td className="px-3 py-2">{d.marca || "Rayflex"}</td>
                      <td className="px-3 py-2">{d.modelo || "---"}</td>
                      <td className="px-3 py-2">{d.fecha_ultimo_mantenimiento?.slice(0, 10) || "---"}</td>
                      <td className="px-3 py-2 space-x-2">
                        <Link className="text-blue-600 underline" to={`/service/doors/${d.id}`}>
                          Ver mantenimiento
                        </Link>
                        <Link className="text-emerald-700 underline" to={`/service/doors/${d.id}#technical`}>
                          Ficha técnica
                        </Link>
                        <button className="text-emerald-700 underline" onClick={() => openEditDoor(d.id)}>
                          Editar
                        </button>
                      </td>
                    </tr>
                  ))}
                  {selectedClient.doors.length === 0 && (
                    <tr>
                      <td colSpan={10} className="px-3 py-4 text-center text-slate-500">
                        Sin equipos para este cliente.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {showDoorModal && (
        <div
          className={`atm-form-overlay atm-service-overlay fixed inset-0 ${doorModalVariant === "side" ? "pointer-events-none" : "bg-black/30 flex items-start justify-center gap-4 overflow-auto p-4"} ${activeModal === "door" ? "z-[70]" : "z-[60]"}`}
        >
          <div
            className={`atm-form-modal atm-service-form ${doorModalVariant === "side" ? "atm-service-form-side absolute right-0 top-0 h-full w-full max-w-md shadow-xl border-l border-slate-200" : "rounded-xl w-full max-w-2xl max-h-[92vh] shadow-xl"} bg-white p-4 overflow-auto pointer-events-auto`}
            onMouseDown={() => setActiveModal("door")}
          >
            <div className="atm-service-form-header flex items-center justify-between mb-2">
              <div className="atm-form-title">
                {editingDoorId ? "Editar equipo" : "Nuevo equipo"}
              </div>
              <button
                type="button"
                className="atm-form-icon-close"
                aria-label="Cerrar formulario de equipo" title="Cerrar"
                onClick={() => setShowDoorModal(false)}
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>
            <div className="atm-service-form-fields grid grid-cols-1 gap-3 md:grid-cols-2">
              <div className="space-y-1 md:col-span-2">
                <label className="text-xs text-slate-500">Organización</label>
                <input
                  className="border rounded px-2 py-1 w-full"
                  placeholder="Buscar organización (nombre o RUC)"
                  list="service-orgs"
                  value={orgSearch}
                  disabled={Boolean(editingDoorId)}
                  onChange={(e) => {
                    const val = e.target.value;
                    setOrgSearch(val);
                    setDoorCodePrefix("");
                    setDoorNextNumber(1);
                    const match = orgOptions.find((o) => {
                      const label = organizationIdentity(o);
                      return label === val;
                    });
                    setDoorForm({
                      ...doorForm,
                      org_id: match ? String(match.id) : "",
                      org_branch_id: "",
                    });
                  }}
                />
                <datalist id="service-orgs">
                  {filteredOrgs.map((o) => (
                    <option key={o.id} value={organizationIdentity(o)} />
                  ))}
                </datalist>
              </div>
              <label className="space-y-1 md:col-span-2">
                <span className="block text-xs text-slate-500">Sucursal</span>
                <select
                  className="w-full rounded border bg-white px-2 py-1"
                  value={doorForm.org_branch_id || ""}
                  onChange={(e) => setDoorForm({ ...doorForm, org_branch_id: e.target.value })}
                  disabled={!doorForm.org_id || doorBranchLoading}
                >
                  <option value="">{doorBranchLoading ? "Cargando sucursales..." : "Sin sucursal"}</option>
                  {doorBranches.map((b) => (
                    <option key={b.id} value={b.id}>{b.name || b.address || `Sucursal ${b.id}`}</option>
                  ))}
                </select>
              </label>
              <div className="space-y-1 md:col-span-2">
                <div className="text-xs text-slate-500">Código ATM</div>
                {editingDoorId ? (
                  <input className="w-full rounded border bg-slate-50 px-2 py-1" value={doorForm.ref_int || ""} readOnly />
                ) : (
                  <div className="flex min-w-0 gap-2">
                    <input
                      className="w-24 shrink-0 rounded border px-2 py-1 uppercase disabled:bg-slate-50"
                      aria-label="Prefijo del Código ATM"
                      value={doorCodePrefix}
                      maxLength={4}
                      disabled={!doorForm.org_id || doorCodeLocked || doorCodeLoading}
                      onChange={(e) => {
                        setDoorCodePrefix(e.target.value.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 3));
                        setDoorCodeError("");
                      }}
                    />
                    <input
                      className="min-w-0 flex-1 rounded border bg-slate-50 px-2 py-1"
                      aria-label="Próximo Código ATM"
                      value={doorCodePrefix ? `${doorCodePrefix}${String(doorNextNumber).padStart(3, "0")}` : ""}
                      readOnly
                    />
                  </div>
                )}
                {doorCodeError && !editingDoorId && <div className="text-xs text-red-600" role="alert">{doorCodeError}</div>}
              </div>
              <input className="w-full rounded border px-2 py-1" placeholder="Nombre de la puerta"
                value={doorForm.nombre} onChange={(e) => setDoorForm({ ...doorForm, nombre: e.target.value })} />
              <input className="w-full rounded border px-2 py-1" placeholder="Sector de la puerta"
                value={doorForm.sector} onChange={(e) => setDoorForm({ ...doorForm, sector: e.target.value })} />
              <div className="min-w-0 space-y-1">
                <label className="block text-xs text-slate-500" htmlFor="service-door-brand">Marca</label>
                <select id="service-door-brand" className="w-full rounded border px-2 py-1"
                  value={customDoorBrand || (doorForm.marca && !catalogBrand) ? "other" : catalogBrand || ""}
                  onChange={(e) => {
                    const other = e.target.value === "other";
                    setCustomDoorBrand(other);
                    setDoorForm({ ...doorForm, marca: other ? "" : e.target.value, modelo: "" });
                  }}
                >
                  <option value="">Seleccionar marca</option>
                  {equipmentBrands.map((brand) => <option key={brand} value={brand}>{brand}</option>)}
                  <option value="other">Otra marca</option>
                </select>
                {(customDoorBrand || (doorForm.marca && !catalogBrand)) && (
                  <input className="w-full rounded border px-2 py-1" aria-label="Nombre de otra marca"
                    placeholder="Escribir marca" maxLength={120} value={doorForm.marca}
                    onChange={(e) => setDoorForm({ ...doorForm, marca: e.target.value, modelo: "" })} />
                )}
                {equipmentCatalogError && <div className="text-xs text-red-600" role="alert">{equipmentCatalogError}</div>}
              </div>
              <div className="min-w-0 space-y-1">
                <label className="block text-xs text-slate-500" htmlFor="service-door-model">Modelo</label>
                {customDoorBrand || (doorForm.marca && !catalogBrand && !equipmentCatalogLoading) ? (
                  <input id="service-door-model" className="w-full rounded border px-2 py-1"
                    placeholder="Modelo del equipo" value={doorForm.modelo}
                    onChange={(e) => setDoorForm({ ...doorForm, modelo: e.target.value })} />
                ) : (
                  <select id="service-door-model" className="w-full rounded border px-2 py-1"
                    value={doorForm.modelo}
                    onChange={(e) => setDoorForm({ ...doorForm, modelo: e.target.value })}
                    disabled={!doorForm.marca || equipmentCatalogLoading || Boolean(equipmentCatalogError)}
                  >
                    <option value="">{equipmentCatalogLoading ? "Cargando modelos..." : "Seleccionar modelo"}</option>
                    {equipmentModels.map((model) => <option key={model} value={model}>{model}</option>)}
                    {doorForm.modelo && !equipmentModels.includes(doorForm.modelo) && (
                      <option value={doorForm.modelo}>{doorForm.modelo} (modelo anterior)</option>
                    )}
                  </select>
                )}
              </div>
              <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.4fr)] md:col-span-2">
                <input
                  className="min-w-0 w-full border rounded px-2 py-1"
                  placeholder="Ancho"
                  value={doorForm.ancho}
                  onChange={(e) => setDoorForm({ ...doorForm, ancho: e.target.value })}
                />
                <input
                  className="min-w-0 w-full border rounded px-2 py-1"
                  placeholder="Alto"
                  value={doorForm.alto}
                  onChange={(e) => setDoorForm({ ...doorForm, alto: e.target.value })}
                />
                <input className="min-w-0 w-full rounded border px-2 py-1" placeholder="Placa O.S."
                  value={doorForm.placa_id} onChange={(e) => setDoorForm({ ...doorForm, placa_id: e.target.value })} />
              </div>
              <input className="w-full rounded border px-2 py-1 md:col-span-2" placeholder="Nro. de serie"
                value={doorForm.nro_serie} onChange={(e) => setDoorForm({ ...doorForm, nro_serie: e.target.value })} />
              <div className="space-y-1">
                <label className="text-xs text-slate-500">Fecha de instalación</label>
                <input
                  type="date"
                  className="border rounded px-2 py-1 w-full"
                  value={doorForm.fecha_instalacion}
                  onChange={(e) => setDoorForm({ ...doorForm, fecha_instalacion: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-slate-500">Fecha último mantenimiento</label>
                <input
                  type="date"
                  className="border rounded px-2 py-1 w-full"
                  value={doorForm.fecha_ultimo_mantenimiento}
                  onChange={(e) =>
                    setDoorForm({ ...doorForm, fecha_ultimo_mantenimiento: e.target.value })
                  }
                />
              </div>
            </div>

            <div className="mt-3">
              <div className="text-sm font-semibold mb-1">Accionadores</div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2 max-h-32 overflow-auto border rounded p-2">
                {actuatorTypes.map((a) => (
                  <label key={a.id} className="text-xs flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={doorForm.actuator_ids.includes(a.id)}
                      onChange={() =>
                        setDoorForm((prev) => ({
                          ...prev,
                          actuator_ids: toggleId(prev.actuator_ids, a.id),
                        }))
                      }
                    />
                    <span>{a.name}</span>
                  </label>
                ))}
              </div>
            </div>

            <DoorTechnicalPanel
              door={{
                id: editingDoorId,
                ...doorForm,
                org_name: orgOptions.find((org) => String(org.id) === String(doorForm.org_id))?.name,
                org_ruc: orgOptions.find((org) => String(org.id) === String(doorForm.org_id))?.ruc,
                org_phone: orgOptions.find((org) => String(org.id) === String(doorForm.org_id))?.phone,
                org_address: orgOptions.find((org) => String(org.id) === String(doorForm.org_id))?.address,
                org_branch_name: doorBranches.find((branch) => String(branch.id) === String(doorForm.org_branch_id))?.name,
              }}
              sheet={doorSheet}
              onSheetChange={setDoorSheet}
              onClearSheet={clearDoorSheet}
              attachments={doorAttachments}
              pendingPdf={pendingDoorPdf}
              setPendingPdf={setPendingDoorPdf}
              pendingPhotos={pendingDoorPhotos}
              setPendingPhotos={setPendingDoorPhotos}
              onRemoveAttachment={removeDoorAttachment}
            />

            <div className="atm-service-form-actions mt-4 flex justify-end gap-2">
              <button className="btn" onClick={() => setShowDoorModal(false)}>Cancelar</button>
              <button className="btn btn-primary" disabled={doorSaving} onClick={saveDoor}>{doorSaving ? "Guardando..." : "Guardar"}</button>
            </div>
          </div>
          {doorModalVariant !== "side" && doorForm.org_id && renderBranchQuickCreatePanel("door")}
        </div>
      )}

      {showCaseModal && (
        <div className={`atm-form-overlay atm-service-overlay fixed inset-0 bg-black/30 flex items-start justify-center gap-4 overflow-auto p-4 ${activeModal === "case" ? "z-[70]" : "z-[60]"}`}>
          <div
            className="atm-form-modal atm-service-form bg-white rounded-xl w-full max-w-xl max-h-[92vh] overflow-auto p-4 shadow-xl"
            onMouseDown={() => setActiveModal("case")}
          >
            <div className="atm-service-form-header flex items-center justify-between mb-2"><div><div className="atm-form-eyebrow">Servicio y mantenimiento</div><div className="atm-form-title">Nuevo servicio</div></div><button type="button" className="atm-form-icon-close" aria-label="Cerrar formulario de servicio" title="Cerrar" onClick={() => setShowCaseModal(false)}><X size={18} aria-hidden="true" /></button></div>
            <div className="atm-service-form-fields grid grid-cols-1 gap-3">
              <label className="space-y-1">
                <span className="block text-xs text-slate-500">Servicio o mantenimiento</span>
                <select
                  className="w-full rounded border bg-white px-2 py-1"
                  value={caseForm.title}
                  onChange={(event) => setCaseForm({ ...caseForm, title: event.target.value })}
                  required
                >
                  <option value="">Seleccionar</option>
                  <option value="Instalación">Instalación</option>
                  <option value="Mantenimiento">Mantenimiento</option>
                  <option value="Reparación">Reparación</option>
                  <option value="Reparación más mantenimiento">Reparación más mantenimiento</option>
                  <option value="Revisión">Revisión</option>
                </select>
              </label>
              <div className="space-y-1">
                <label className="text-xs text-slate-500">Organizacion</label>
                <input
                  className="border rounded px-2 py-1 w-full"
                  placeholder="Buscar organizacion (nombre o RUC)"
                  list="service-case-orgs"
                  value={caseForm.org_label || ""}
                  onChange={(e) => {
                    const val = e.target.value;
                    const match = orgOptions.find((o) => {
                      const label = organizationIdentity(o);
                      return label === val;
                    });
                    setCaseForm({
                      ...caseForm,
                      org_label: val,
                      org_id: match ? String(match.id) : "",
                      org_branch_id: "",
                      door_ids: [],
                    });
                  }}
                />
                <datalist id="service-case-orgs">
                  {orgOptions.map((o) => (
                    <option key={o.id} value={organizationIdentity(o)} />
                  ))}
                </datalist>
              </div>
              <div className="atm-service-form-group border p-3 space-y-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-600">Sucursal</label>
                  <select
                    className="border rounded px-2 py-1 w-full bg-white"
                    value={caseForm.org_branch_id || ""}
                    onChange={(e) => setCaseForm({ ...caseForm, org_branch_id: e.target.value, door_ids: [] })}
                    required
                    disabled={!caseForm.org_id}
                  >
                    <option value="">{caseBranchLoading ? "Cargando sucursales..." : "Seleccionar sucursal"}</option>
                    {(caseBranches || []).map((b) => (
                      <option key={b.id} value={b.id}>{b.name || b.address || `Sucursal ${b.id}`}</option>
                    ))}
                  </select>
                </div><p className="text-[11px] text-slate-500">Los equipos sin sucursal se muestran siempre como apoyo.</p>
              </div>
              <div className="atm-service-form-group border rounded p-2">
                <div className="flex items-center justify-between mb-2">
                  <div className="text-xs text-slate-500">Equipos del cliente ({caseDoors.length})</div>
                  <button
                    type="button"
                    className="text-xs text-blue-600 hover:underline disabled:cursor-not-allowed disabled:opacity-50"
                    disabled={!caseForm.org_id}
                    onClick={() => {
                      setEditingDoorId(null);
                      setDoorForm({
                        ...emptyDoor,
                        org_id: caseForm.org_id || "",
                        org_branch_id: caseForm.org_branch_id || "",
                      });
                      resetDoorTechnical();
                      setCustomDoorBrand(false);
                      setOrgSearch(caseForm.org_label || "");
                      setDoorModalVariant("side");
                      setActiveModal("door");
                      setShowDoorModal(true);
                    }}
                  >
                    + Agregar equipo
                  </button>
                </div>
                <div className="max-h-40 overflow-auto space-y-1">
                  {caseDoors.length === 0 && (
                    <div className="text-xs text-slate-500">
                      {caseForm.org_id
                        ? "No hay equipos cargados. Agregá el primero para crear el servicio."
                        : "Seleccioná una organización para ver sus equipos."}
                    </div>
                  )}
                  {caseDoors.map((d, index) => {
                    const checked = (caseForm.door_ids || []).includes(d.id);
                    return (
                      <label key={d.id} className="flex min-w-0 items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => {
                            const next = checked
                              ? (caseForm.door_ids || []).filter((id) => id !== d.id)
                              : [...(caseForm.door_ids || []), d.id];
                            setCaseForm({ ...caseForm, door_ids: next });
                          }}
                        />
                        <span className="w-6 shrink-0 text-right font-semibold tabular-nums text-emerald-700">{String(index + 1).padStart(2, "0")}</span>
                        <span className="min-w-0 flex-1 truncate" title={doorLabel(d)}>{doorLabel(d)}</span>
                      </label>
                    );
                  })}
                </div>
                {selectedDoors.length > 0 && (
                  <div className="mt-3">
                    <div className="text-xs text-slate-500 mb-2">Seleccionadas ({selectedDoors.length})</div>
                    <div className="flex flex-wrap gap-2">
                      {selectedDoors.map((d) => (
                        <Link
                          key={d.id}
                          to={`/service/doors/${d.id}`}
                          className="px-2 py-1 text-xs bg-slate-100 rounded hover:bg-slate-200"
                        >
                          {String(caseDoors.indexOf(d) + 1).padStart(2, "0")} · {doorLabel(d)}
                        
                        </Link>
                      ))}
                    </div>
                  </div>
                )}
              </div>
              <div className="space-y-1">
                <div className="text-xs text-slate-500">Etapa inicial</div>
                <div className="w-full rounded border bg-slate-50 px-2 py-1 text-slate-700" aria-label="Etapa inicial: A cotizar">
                  A cotizar
                </div>
              </div>
              <label className="space-y-1"><span className="block text-xs text-slate-500">Fecha programada</span>
                <input
                  type="date"
                  className="w-full border rounded px-2 py-1"
                  value={caseForm.scheduled_date}
                  onChange={(e) => setCaseForm({ ...caseForm, scheduled_date: e.target.value })}
                />
              </label>
            </div>
            <div className="atm-service-form-actions mt-4 flex justify-end gap-2">
              <button className="btn" onClick={() => setShowCaseModal(false)}>Cancelar</button>
              <button className="btn btn-primary" onClick={createCase}>Crear</button>
            </div>
          </div>
          {caseForm.org_id && renderBranchQuickCreatePanel("case")}
        </div>
      )}
    </div>
  );
}



