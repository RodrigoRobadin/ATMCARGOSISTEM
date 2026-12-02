// client/src/components/NewOperationModal.jsx
import React, { useEffect, useMemo, useRef, useState } from "react";
import { organizationIdentity } from "../utils/organizationIdentity";
import { api } from "../api";
import { useAuth } from "../auth.jsx";
import useParamOptions from "../hooks/useParamOptions";
import { LOGISTICS_COUNTRIES, LOGISTICS_LOCATION_OPTIONS } from "../data/logisticsCatalog";

const Input = (props) => (
  <input
    className="w-full border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-black/10"
    {...props}
  />
);

const Select = ({ children, ...props }) => (
  <select
    className="w-full border rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-black/10"
    {...props}
  >
    {children}
  </select>
);

// Tipos de carga por modalidad
const LOAD_TYPES = {
  AEREO: ["LCL"],
  MARITIMO: ["FCL", "LCL"],
  TERRESTRE: ["FTL", "LTL", "FCL"],
  MULTIMODAL: ["FCL", "N/A"],
};

const CONTAINER_TYPES = [
  { value: "40 ST", label: "40 ST" },
  { value: "20 ST", label: "20 ST" },
  { value: "Reefer 40", label: "Reefer 40" },
  { value: "Reefer 20", label: "Reefer 20" },
  { value: "HC", label: "HC" },
];

// Fallback para Tipo de operación
const OP_TYPE_FALLBACK = [
  { value: "IMPORT", label: "Importación" },
  { value: "EXPORT", label: "Exportación" },
  { value: "EXTERIOR", label: "Exterior" },
];

// Helpers de labels
const OP_LABELS = {
  IMPORT: "Importación",
  EXPORT: "Exportación",
  EXTERIOR: "Exterior",
};
const opLabel = (v) => OP_LABELS[v] || v || "";

const FALLBACK_COUNTRIES = LOGISTICS_COUNTRIES;

const FALLBACK_CITIES = LOGISTICS_LOCATION_OPTIONS.map((location, idx) => ({
  id: idx + 1,
  country_iso2: location.country_iso2,
  city_code: location.code,
  name: location.name,
}));

// Normalizador robusto para options de tipo de operación
function normalizeOpTypeOptions(raw) {
  let src = raw;
  if (raw && raw.operation_type) src = raw.operation_type;
  if (Array.isArray(src)) {
    const mapped = src
      .map((o) => {
        if (!o) return null;
        if (typeof o === "string") return { value: o, label: opLabel(o) };
        if (typeof o === "object") {
          const v = o.value ?? o.key ?? o.code ?? null;
          const l = o.label ?? opLabel(v);
          if (!v) return null;
          return { value: String(v), label: String(l || v) };
        }
        return null;
      })
      .filter(Boolean);
    return mapped.length ? mapped : OP_TYPE_FALLBACK;
  }
  return OP_TYPE_FALLBACK;
}

/* ====================  ExecSelect (usuarios del sistema)  ==================== */
function ExecSelect({ value, onChange }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(false);

  // para decidir si abre hacia arriba o hacia abajo
  const containerRef = useRef(null);
  const [placement, setPlacement] = useState("down"); // "down" | "up"

  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        // Endpoint minimal que no requiere admin
        const { data } = await api.get("/users/select", { params: { active: 1 } });
        const list = (Array.isArray(data) ? data : [])
          .map((u) => {
            const id = u.id ?? u.user_id ?? null;
            const name =
              u.name ??
              (([u.first_name, u.last_name].filter(Boolean).join(" ")) ||
                u.username ||
                u.email ||
                null);
            if (!id || !name) return null;
            return { id, name: String(name) };
          })
          .filter(Boolean);
        setUsers(list);
      } catch {
        setUsers([]);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const filtered = useMemo(() => {
    const f = q.trim().toLowerCase();
    if (!f) return users;
    return users.filter((u) => u.name.toLowerCase().includes(f));
  }, [q, users]);

  const currentLabel =
    users.find((u) => String(u.id) === String(value))?.name || "";

  // calcula si hay más espacio arriba o abajo
  const recalcPlacement = () => {
    try {
      const el = containerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const viewportH =
        window.innerHeight || document.documentElement.clientHeight || 0;

      const spaceBelow = viewportH - rect.bottom;
      const spaceAbove = rect.top;
      const estimatedHeight = 260; // ~ max-h-64 + paddings

      if (spaceBelow < estimatedHeight && spaceAbove > spaceBelow) {
        setPlacement("up");
      } else {
        setPlacement("down");
      }
    } catch {
      // noop
    }
  };

  // cerrar al click afuera / ESC y recalcular en resize/scroll
  useEffect(() => {
    const onClick = (e) => {
      if (!containerRef.current) return;
      if (!containerRef.current.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === "Escape") setOpen(false);
    };
    const onResizeScroll = () => {
      if (open) recalcPlacement();
    };

    window.addEventListener("click", onClick);
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", onResizeScroll);
    window.addEventListener("scroll", onResizeScroll, true);

    return () => {
      window.removeEventListener("click", onClick);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onResizeScroll);
      window.removeEventListener("scroll", onResizeScroll, true);
    };
  }, [open]);

  return (
    <div className="relative" ref={containerRef}>
      <div className="flex gap-2">
        <input
          className="w-full border rounded-lg px-3 py-2 text-sm"
          value={currentLabel}
          onFocus={() => {
            recalcPlacement();
            setOpen(true);
          }}
          placeholder="Buscar usuario…"
          readOnly
        />
        <button
          type="button"
          className="px-2 border rounded-lg text-sm"
          onClick={() => {
            if (!open) recalcPlacement();
            setOpen((o) => !o);
          }}
          title="Seleccionar ejecutivo"
        >
          {open ? "▲" : "▼"}
        </button>
      </div>

      {open && (
        <div
          className={
            "absolute z-30 w-full bg-white border rounded-lg shadow-lg max-h-64 overflow-auto " +
            (placement === "up" ? "bottom-full mb-1" : "mt-1")
          }
        >
          <div className="p-2">
            <input
              className="w-full border rounded px-2 py-1 text-sm"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Filtrar…"
              autoFocus
            />
          </div>
          {loading && (
            <div className="px-3 py-2 text-xs text-slate-500">Cargando…</div>
          )}
          {!loading && filtered.length === 0 && (
            <div className="px-3 py-2 text-xs text-slate-500">Sin resultados</div>
          )}
          {!loading &&
            filtered.map((u) => (
              <div
                key={u.id}
                className="px-3 py-2 text-sm hover:bg-slate-100 cursor-pointer"
                onMouseDown={(e) => {
                  e.preventDefault();
                  onChange?.(u.id);
                  setOpen(false);
                }}
              >
                {u.name}
              </div>
            ))}
        </div>
      )}
    </div>
  );
}

/* ====================  Helpers de red (orgs/contacts)  ==================== */
async function searchOrganizations(term) {
  const q = String(term || "").trim();
  if (q.length < 2) return [];
  const attempts = [
    async () => {
      const { data } = await api.get("/search", { params: { q } });
      const arr = data?.organizations || data?.orgs || [];
      return normalizeOrgs(arr);
    },
    async () => {
      const { data } = await api.get("/organizations", { params: { search: q } });
      return normalizeOrgs(data);
    },
    async () => {
      const { data } = await api.get("/organizations", { params: { q } });
      return normalizeOrgs(data);
    },
    async () => {
      const { data } = await api.get("/organizations", { params: { name_like: q } });
      return normalizeOrgs(data);
    },
  ];
  for (const run of attempts) {
    try {
      const out = await run();
      if (Array.isArray(out) && out.length) return out;
    } catch (_) {}
  }
  return [];
}

function normalizeOrgs(data) {
  const arr = Array.isArray(data) ? data : Array.isArray(data?.items) ? data.items : [];
  return arr
    .map((o) => {
      if (!o) return null;
      const id = o.id ?? o.org_id ?? o.organization_id ?? null;
      const name = o.name ?? o.org_name ?? o.title ?? null;
      if (!id || !name) return null;
      const ruc = o.tax_id || o.ruc || o.document || o.doc || o.code || "";
      return { id, name: String(name), ruc: String(ruc || ""), display: organizationIdentity({ ...o, name, ruc }) };
    })
    .filter(Boolean);
}

async function fetchContactsByOrg(orgId) {
  if (!orgId) return [];
  const attempts = [
    async () => {
      const { data } = await api.get(`/organizations/${orgId}/contacts`);
      return normalizeContacts(data);
    },
    async () => {
      const { data } = await api.get(`/contacts`, { params: { org_id: orgId } });
      return normalizeContacts(data);
    },
    async () => {
      const { data } = await api.get(`/contacts`, { params: { organization_id: orgId } });
      return normalizeContacts(data);
    },
  ];
  for (const run of attempts) {
    try {
      const out = await run();
      if (Array.isArray(out)) return out;
    } catch (_) {}
  }
  return [];
}

function normalizeContacts(data) {
  const arr = Array.isArray(data) ? data : Array.isArray(data?.items) ? data.items : [];
  return arr
    .map((c) => {
      if (!c) return null;
      const id = c.id ?? c.contact_id ?? null;
      const fullNameFromParts = ((c.first_name || "") + " " + (c.last_name || "")).trim();
      const name = c.name ?? (fullNameFromParts || c.fullname || null);
      if (!id || !name) return null;
      const email = c.email ?? c.mail ?? null;
      const phone = c.phone ?? c.tel ?? c.mobile ?? null;
      return { id, name: String(name), email: email || "", phone: phone || "", org_id: c.org_id ?? null };
    })
    .filter(Boolean);
}

// Hook debounce
function useDebounced(value, ms = 250) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/* ====================  Componente principal  ==================== */
export default function NewOperationModal({
  onClose,
  pipelineId,
  stages,
  onCreated,
  defaultBusinessUnitId,
}) {
  const { user } = useAuth();
  const creatorId = String(user?.id || "");
  const [referencePreview, setReferencePreview] = useState("—");

  // Transporte / carga
  const [modo, setModo] = useState("");
  const [clase, setClase] = useState("");
  const [origen, setOrigen] = useState("");
  const [destino, setDestino] = useState("");
  const [originCountry, setOriginCountry] = useState("");
  const [destinationCountry, setDestinationCountry] = useState("");
  const [originCityId, setOriginCityId] = useState("");
  const [destinationCityId, setDestinationCityId] = useState("");

  const [countries] = useState(FALLBACK_COUNTRIES);
  const [cities] = useState(FALLBACK_CITIES);

  const isFcl = String(clase || "").toUpperCase() === "FCL";

  useEffect(() => {
    if (isFcl) {
      setUnidad("Contenedores");
      setContainerRows((prev) => (prev && prev.length ? prev : [{ type: "", qty: "" }]));
    } else {
      setContainerRows([]);
    }
  }, [isFcl]);


  // Tipo de operación
  const [tipoOp, setTipoOp] = useState(""); // IMPORT | EXPORT | EXTERIOR
  const [tipoOpManual, setTipoOpManual] = useState(false);

  // Carga
  const [mercaderia, setMercaderia] = useState("");
  const [cantidad, setCantidad] = useState("");
  const [unidad, setUnidad] = useState("Bultos");
  const [peso, setPeso] = useState("");
  const [volumen, setVolumen] = useState("");
  const [containerRows, setContainerRows] = useState([]);

  // Negocio/CRM
  const [businessUnits, setBusinessUnits] = useState([]);
  const [businessUnitId, setBusinessUnitId] = useState(defaultBusinessUnitId || "");
  const [stageId, setStageId] = useState(stages?.[0]?.id || null);
  const [execId, setExecId] = useState(creatorId);

  useEffect(() => {
    if (creatorId) setExecId((current) => current || creatorId);
  }, [creatorId]);

  const [saving, setSaving] = useState(false);

  // Empresa / contacto
  const [orgName, setOrgName] = useState("");
  const [orgRuc, setOrgRuc] = useState("");
  const [contactName, setContactName] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [contactEmail, setContactEmail] = useState("");

  // Autocomplete: Organización
  const [orgQuery, setOrgQuery] = useState("");
  const debOrg = useDebounced(orgQuery, 250);
  const [orgOpen, setOrgOpen] = useState(false);
  const [orgLoading, setOrgLoading] = useState(false);
  const [orgResults, setOrgResults] = useState([]);
  const [selectedOrg, setSelectedOrg] = useState(null);
  const [selectedContact, setSelectedContact] = useState(null);

  // Contactos: locales por organización
  const [contacts, setContacts] = useState([]);
  // Contactos: búsqueda global (cuando NO hay organización)
  const [contactResults, setContactResults] = useState([]);
  const [contactLoading, setContactLoading] = useState(false);

  const [contactOpen, setContactOpen] = useState(false);
  const [contactFilter, setContactFilter] = useState("");
  const debContact = useDebounced(contactFilter, 250);

  // Refs
  const orgBoxRef = useRef(null);
  const contactBoxRef = useRef(null);

  // Parámetros: Tipo de operación
  const { options: paramOptions, loading: loadingParams } = useParamOptions(
    ["operation_type"],
    { onlyActive: true, fallback: { operation_type: OP_TYPE_FALLBACK }, useDefaults: true }
  );

  const tipoOperacionOptions = useMemo(() => {
    return normalizeOpTypeOptions(paramOptions);
  }, [paramOptions]);

  // Opciones de "tipo de carga" según modalidad
  const tipoCargaOptions = useMemo(() => {
    if (!modo) return [];
    return LOAD_TYPES[modo] || [];
  }, [modo]);
  const countryByIso2 = useMemo(() => {
    return new Map(countries.map((c) => [c.iso2, c]));
  }, [countries]);

  const cityOptions = useMemo(() => {
    return cities.slice().sort((a, b) => a.name.localeCompare(b.name));
  }, [cities]);

  function handleOriginValue(val) {
    setOrigen(val);
    const match = /^([A-Z]{2})\s*-\s*([A-Z0-9]{3})/i.exec(val || "");
    if (!match) {
      setOriginCityId("");
      setOriginCountry("");
      return;
    }
    const iso2 = match[1].toUpperCase();
    const code = match[2].toUpperCase();
    const city = cities.find(
      (c) =>
        c.country_iso2 === iso2 &&
        String(c.city_code || "").toUpperCase() === code
    );
    if (!city) {
      setOriginCityId("");
      setOriginCountry(iso2);
      return;
    }
    setOriginCityId(String(city.id));
    setOriginCountry(iso2);
  }

  function handleDestinationValue(val) {
    setDestino(val);
    const match = /^([A-Z]{2})\s*-\s*([A-Z0-9]{3})/i.exec(val || "");
    if (!match) {
      setDestinationCityId("");
      setDestinationCountry("");
      return;
    }
    const iso2 = match[1].toUpperCase();
    const code = match[2].toUpperCase();
    const city = cities.find(
      (c) =>
        c.country_iso2 === iso2 &&
        String(c.city_code || "").toUpperCase() === code
    );
    if (!city) {
      setDestinationCityId("");
      setDestinationCountry(iso2);
      return;
    }
    setDestinationCityId(String(city.id));
    setDestinationCountry(iso2);
  }

  // Ajuste de tipo de carga al cambiar modalidad
  useEffect(() => {
    if (!modo) {
      setClase("");
      return;
    }
    const opts = LOAD_TYPES[modo] || [];
    if (!opts.includes(clase)) setClase(opts[0] || "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modo]);

  // Cargar unidades de negocio
  useEffect(() => {
    (async () => {
      try {
        const { data } = await api.get("/business-units").catch(() => ({ data: [] }));
        setBusinessUnits(Array.isArray(data) ? data : []);
        if (!businessUnitId && Array.isArray(data) && data.length) {
          setBusinessUnitId(data[0].id);
        }
      } catch {
        setBusinessUnits([]);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const availableStages = Array.isArray(stages) ? stages : [];
    if (!availableStages.length) return;
    const currentExists = availableStages.some((stage) => String(stage.id) === String(stageId || ""));
    if (!currentExists) setStageId(availableStages[0].id);
  }, [stages, stageId]);

  useEffect(() => {
    if (defaultBusinessUnitId) setBusinessUnitId(defaultBusinessUnitId);
  }, [defaultBusinessUnitId]);

  // Sugerir tipo de operación
  useEffect(() => {
    if (tipoOpManual) return;
    const o = (origen || "").toLowerCase();
    const d = (destino || "").toLowerCase();
    const isPY = (s) =>
      s.includes("paraguay") ||
      s.includes("py") ||
      s.includes("asu") ||
      s.includes("asunción") ||
      s.includes("asuncion");
    if (o && d) {
      if (isPY(o) && !isPY(d)) setTipoOp("EXPORT");
      else if (isPY(d) && !isPY(o)) setTipoOp("IMPORT");
      else if (!isPY(o) && !isPY(d)) setTipoOp("EXTERIOR");
    }
  }, [origen, destino, tipoOpManual]);

  // Validar valor seleccionado vs opciones
  useEffect(() => {
    const valid = new Set((tipoOperacionOptions || []).map((x) => x.value));
    if (tipoOp && !valid.has(tipoOp)) setTipoOp("");
  }, [tipoOperacionOptions, tipoOp]);

  // Referencia visual
  useEffect(() => {
    const parts = [modo, clase, origen, destino].map((x) => (x || "").trim()).filter(Boolean);
    setReferencePreview(parts.length ? parts.join(" • ") : "—");
  }, [modo, clase, origen, destino]);

  const validationIssues = useMemo(() => {
    const issues = [];
    if (!pipelineId) issues.push("pipeline");
    if (!stageId) issues.push("etapa");
    if (!businessUnitId) issues.push("unidad de negocio");
    if (!(modo || "").trim()) issues.push("modalidad");
    if (!(clase || "").trim()) issues.push("tipo de carga");
    if (!(origen || "").trim()) issues.push("origen");
    if (!(destino || "").trim()) issues.push("destino");
    if (!orgName.trim()) issues.push("organización");
    if (!orgRuc.trim()) issues.push("RUC");
    if (!contactName.trim()) issues.push("contacto");
    if (!contactPhone.trim()) issues.push("número de contacto");
    if (!contactEmail.trim()) issues.push("email de contacto");
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail.trim())) issues.push("email de contacto válido");
    if (!execId) issues.push("ejecutivo de cuenta");
    return issues;
  }, [pipelineId, stageId, businessUnitId, modo, clase, origen, destino, selectedOrg, orgName, orgRuc, contactName, contactPhone, contactEmail, execId]);

  const canSave = validationIssues.length === 0;

  // Autocomplete ORG
  useEffect(() => {
    let live = true;
    (async () => {
      if (debOrg.trim().length < 2) {
        if (live) { setOrgResults([]); setOrgLoading(false); }
        return;
      }
      setOrgLoading(true);
      try {
        const rows = await searchOrganizations(debOrg);
        if (!live) return;
        setOrgResults(rows);
      } finally {
        if (live) setOrgLoading(false);
      }
    })();
    return () => { live = false; };
  }, [debOrg]);

  function handleOrgInput(e) {
    const v = e.target.value.toUpperCase();
    setOrgName(v);
    setOrgQuery(v);
    setSelectedOrg(null);
    setSelectedContact(null);
    setExecId(creatorId);
    setOrgRuc("");
    setContacts([]);
    setContactName("");
    setContactEmail("");
    setContactPhone("");
    if (v.trim().length >= 2) setOrgOpen(true);
  }

  async function selectOrganization(org) {
    const uppercaseName = String(org.name || '').toUpperCase();
    setSelectedOrg({ ...org, name: uppercaseName });
    setOrgName(uppercaseName);
    setOrgQuery(uppercaseName);
    setOrgOpen(false);
    setSelectedContact(null);

    const [detailResponse, list] = await Promise.all([
      api.get(`/organizations/${org.id}`).catch(() => ({ data: org })),
      fetchContactsByOrg(org.id),
    ]);
    const detail = detailResponse?.data?.organization || detailResponse?.data || org;
    const organizationAdvisorId = detail?.advisor_user_id || detail?.owner_user_id || "";
    setSelectedOrg({ ...detail, id: org.id, name: uppercaseName });
    setExecId(String(organizationAdvisorId || creatorId));
    setOrgRuc(detail?.ruc || detail?.tax_id || org.ruc || "");
    setContacts(list || []);

    if (list?.length === 1) {
      const c = list[0];
      setSelectedContact(c);
      setContactName(c.name || "");
      setContactEmail(c.email || detail?.email || "");
      setContactPhone(c.phone || detail?.phone || "");
    } else {
      setSelectedContact(null);
      setContactName("");
      setContactEmail(detail?.email || "");
      setContactPhone(detail?.phone || "");
    }
  }

  // Cerrar dropdowns al click afuera
  useEffect(() => {
    function onClick(e) {
      if (orgBoxRef.current && !orgBoxRef.current.contains(e.target)) {
        setOrgOpen(false);
      }
      if (contactBoxRef.current && !contactBoxRef.current.contains(e.target)) {
        setContactOpen(false);
      }
    }
    window.addEventListener("click", onClick);
    return () => window.removeEventListener("click", onClick);
  }, []);

  // Contactos: abrir + filtrar (cuando hay organización)
  const filteredContacts = useMemo(() => {
    const f = (contactFilter || "").toLowerCase();
    if (!f) return contacts;
    return contacts.filter(
      (c) =>
        c.name?.toLowerCase().includes(f) ||
        c.email?.toLowerCase().includes(f) ||
        c.phone?.toLowerCase().includes(f)
    );
  }, [contacts, contactFilter]);

  // Contactos: búsqueda global si NO hay organización
  useEffect(() => {
    let live = true;
    const q = debContact?.trim();
    if (selectedOrg) { setContactResults([]); setContactLoading(false); return; }
    if (!q || q.length < 2) { setContactResults([]); setContactLoading(false); return; }

    (async () => {
      try {
        setContactLoading(true);
        const { data } = await api.get("/contacts", { params: { q, limit: 8 } }).catch(() => ({ data: [] }));
        if (!live) return;
        setContactResults(normalizeContacts(data));
      } catch {
        if (live) setContactResults([]);
      } finally {
        if (live) setContactLoading(false);
      }
    })();

    return () => { live = false; };
  }, [debContact, selectedOrg]);

  function handleContactInput(e) {
    const v = e.target.value;
    setSelectedContact(null);
    setContactName(v);
    setContactFilter(v);
    if ((selectedOrg && contacts.length) || v.trim().length >= 2) {
      setContactOpen(true);
    }
  }

  function selectContact(c) {
    setSelectedContact(c);
    setContactName(c.name || "");
    setContactEmail(c.email || "");
    setContactPhone(c.phone || "");
    setContactOpen(false);
  }

  const addContainerRow = () => setContainerRows((prev) => ([...(prev || []), { type: '', qty: '', cntr_no: '', seal_no: '' }]));
const setContainerRow = (idx, key, value) => {
  setContainerRows((prev) => {
    const arr = [...(prev || [])];
    arr[idx] = { ...(arr[idx] || {}), [key]: value };
    return arr;
  });
};
const removeContainerRow = (idx) => {
  setContainerRows((prev) => {
    const arr = [...(prev || [])];
    arr.splice(idx, 1);
    return arr;
  });
};
  const normalizedContainers = () =>
  (containerRows || [])
    .map((r) => ({
      type: String(r?.type || '').trim(),
      qty: String(r?.qty || '').trim(),
      cntr_no: String(r?.cntr_no || '').trim(),
      seal_no: String(r?.seal_no || '').trim(),
    }))
    .filter((r) => r.type && Number(r.qty || 0) > 0)
    .map((r) => ({
      type: r.type,
      qty: Number(r.qty || 0),
      cntr_no: r.cntr_no || '',
      seal_no: r.seal_no || ''
    }));

async function handleCreate(e) {
    e?.preventDefault?.();
    if (saving) return;
    if (!canSave) {
      window.alert(`Completa los siguientes campos: ${validationIssues.join(", ")}.`);
      return;
    }
    setSaving(true);
    try {
      const titleFromForm = `${orgName}`.trim();
      const fallbackPieces = [modo || "", clase || "", mercaderia || ""].filter(Boolean);
      const safeTitle =
        titleFromForm ||
        (fallbackPieces.length ? fallbackPieces.join(" • ") : "") ||
        "Operación";

      const payload = {
        pipeline_id: pipelineId,
        stage_id: stageId,
        title: safeTitle,
        value: 0,
        business_unit_id: businessUnitId || null,
        enforce_complete_data: true,
        account_exec_id: Number(execId),
        organization: { ...(selectedOrg?.id ? { id: selectedOrg.id } : {}), name: orgName.trim().toUpperCase(), ruc: orgRuc.trim() },
        contact: {
          ...(selectedContact?.id ? { id: selectedContact.id } : {}),
          name: contactName.trim(),
          phone: contactPhone.trim(),
          email: contactEmail.trim(),
        },
      };

      const { data: created } = await api.post("/deals", payload);
      const dealId = created?.id;
      if (!dealId) throw new Error("No se obtuvo el ID de la operación");
      const originCountryObj = countries.find((c) => c.iso2 === originCountry) || null;
      const destinationCountryObj =
        countries.find((c) => c.iso2 === destinationCountry) || null;

      const cfPayloads = [
        { key: "modalidad_carga", label: "Modalidad de carga", type: "select", value: modo },
        { key: "tipo_carga", label: "Tipo de carga", type: "select", value: clase },
        { key: "tipo_operacion", label: "Tipo de operación", type: "select", value: tipoOp || "" },
        { key: "origen_pto", label: "Origen", type: "text", value: origen || "" },
        { key: "destino_pto", label: "Destino", type: "text", value: destino || "" },
        { key: "mercaderia", label: "Mercadería", type: "text", value: mercaderia || "" },
        { key: "cant_bultos", label: "Cant bultos", type: "number", value: cantidad || "" },
        { key: "peso_bruto", label: "Peso (kg)", type: "text", value: peso || "" },
        { key: "vol_m3", label: "Vol m³", type: "text", value: volumen || "" },
        { key: "unidad", label: "Unidad", type: "text", value: unidad || "" },
      ];
      if (originCountryObj) {
        cfPayloads.push(
          { key: "origen_pais_iso2", label: "Origen Pais ISO2", type: "text", value: originCountryObj.iso2 },
          { key: "origen_pais_iso3", label: "Origen Pais ISO3", type: "text", value: originCountryObj.iso3 },
          {
            key: "origen_pais_num",
            label: "Origen Pais ISO Num",
            type: "number",
            value: String(Number(originCountryObj.iso_num || 0)),
          }
        );
      }
      if (destinationCountryObj) {
        cfPayloads.push(
          { key: "destino_pais_iso2", label: "Destino Pais ISO2", type: "text", value: destinationCountryObj.iso2 },
          { key: "destino_pais_iso3", label: "Destino Pais ISO3", type: "text", value: destinationCountryObj.iso3 },
          {
            key: "destino_pais_num",
            label: "Destino Pais ISO Num",
            type: "number",
            value: String(Number(destinationCountryObj.iso_num || 0)),
          }
        );
      }
      if (originCityId) {
        cfPayloads.push({
          key: "origen_ciudad_id",
          label: "Origen Ciudad ID",
          type: "number",
          value: String(originCityId),
        });
      }
      if (destinationCityId) {
        cfPayloads.push({
          key: "destino_ciudad_id",
          label: "Destino Ciudad ID",
          type: "number",
          value: String(destinationCityId),
        });
      }
      await Promise.all(cfPayloads.map((p) => api.post(`/deals/${dealId}/custom-fields`, p)));


      // Guardar snapshot por modalidad (CF JSON) para que quede pre-cargado en el detalle
      const saveSnapshot = async (modalKey, payload) => {
        try {
          await api.post(`/deals/${dealId}/custom-fields`, {
            key: modalKey,
            label: `OP ${modalKey.replace('op_', '').replace('_json', '').toUpperCase()} JSON`,
            type: 'json',
            value: JSON.stringify(payload || {}),
          });
        } catch {
          // no-op
        }
      };

      const containersPayload = isFcl ? normalizedContainers() : [];



      if (modo === "MARITIMO") {
        const oceanPayload = {
          load_type: clase,
          pol: origen || "",
          pod: destino || "",
          commodity: mercaderia || "",
          packages: cantidad || "",
          weight_kg: peso || "",
          volume_m3: volumen || "",
          containers_json: containersPayload,
        };
        await saveSnapshot('op_ocean_json', oceanPayload);
        await api.put(`/operations/${dealId}/ocean`, {
          load_type: clase,
          pol: origen || "",
          pod: destino || "",
          commodity: mercaderia || "",
          packages: cantidad || "",
          weight_kg: peso || "",
          volume_m3: volumen || "",
          containers_json: containersPayload,
        }).catch(() => {});
      } else if (modo === "TERRESTRE") {
        const roadPayload = {
          cargo_class: clase,
          origin_city: origen || "",
          destination_city: destino || "",
          commodity: mercaderia || "",
          packages: cantidad || "",
          weight_kg: peso || "",
          volume_m3: volumen || "",
          containers_json: containersPayload,
        };
        await saveSnapshot('op_road_json', roadPayload);
        await api.put(`/operations/${dealId}/road`, {
          cargo_class: clase,
          origin_city: origen || "",
          destination_city: destino || "",
          commodity: mercaderia || "",
          packages: cantidad || "",
          weight_kg: peso || "",
          volume_m3: volumen || "",
          containers_json: containersPayload,
        }).catch(() => {});
      } else if (modo === "AEREO") {
        await api.put(`/operations/${dealId}/air`, {
          origin_airport: origen || "",
          destination_airport: destino || "",
          commodity: mercaderia || "",
          packages: cantidad || "",
          weight_gross_kg: peso || "",
          volume_m3: volumen || "",
        }).catch(() => {});
      } else if (modo === "MULTIMODAL") {
        const multiPayload = {
          cargo_type: clase,
          origin_port: origen || "",
          destination_port: destino || "",
          commodity: mercaderia || "",
          packages: cantidad || "",
          weight_gross_kg: peso || "",
          volume_m3: volumen || "",
          containers_json: containersPayload,
        };
        await saveSnapshot('op_multimodal_json', multiPayload);
        await api.put(`/operations/${dealId}/multimodal`, {
          cargo_type: clase,
          origin_port: origen || "",
          destination_port: destino || "",
          commodity: mercaderia || "",
          packages: cantidad || "",
          weight_gross_kg: peso || "",
          volume_m3: volumen || "",
          containers_json: containersPayload,
        }).catch(() => {});
      }

      onCreated?.(created);
      onClose?.();
    } catch (err) {
      console.error("POST /deals failed:", {
        message: err?.message,
        status: err?.response?.status,
        data: err?.response?.data,
      });
      alert(
        `No se pudo crear la operación.\n` +
          `Status: ${err?.response?.status || "?"}\n` +
          `Detalle: ${JSON.stringify(err?.response?.data || {}, null, 2)}`
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="atm-form-overlay fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4 overflow-y-auto">
      <div className="atm-form-modal w-full max-w-3xl bg-white rounded-2xl shadow-xl">
        <div className="atm-form-header px-4 py-3 border-b flex items-center justify-between">
          <div>
            <div className="atm-form-eyebrow">ATM Cargo</div>
            <div className="atm-form-title">Nueva operación <span>{referencePreview}</span></div>
          </div>
        <button type="button" className="atm-form-close text-sm px-3 py-1.5 rounded-lg border" onClick={onClose}>
            Cerrar
          </button>
        </div>

        <form onSubmit={handleCreate} className="atm-form-body p-4 grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Empresa / contacto */}
          <div className="atm-form-section">
            <div className="font-medium mb-2">Cliente</div>
            <div className="grid gap-2">
              <label className="text-sm" ref={orgBoxRef}>
                Organización *
                <div className="relative">
                  <Input
                    value={orgName}
                    onChange={handleOrgInput}
                    onFocus={() => orgQuery.trim().length >= 2 && setOrgOpen(true)}
                    placeholder="Ej: ACME S.A."
                    autoComplete="off"
                    spellCheck={false}
                    required
                  />
                  {selectedOrg && <div className="mt-1 text-xs text-slate-600">{organizationIdentity(selectedOrg)}</div>}
                  {orgOpen && (
                    <div className="absolute z-20 mt-1 w-full bg-white border rounded-lg shadow-lg max-h-64 overflow-auto">
                      {orgLoading && (
                        <div className="px-3 py-2 text-xs text-slate-500">Buscando…</div>
                      )}
                      {!orgLoading && orgResults.length === 0 && (
                        <div className="px-3 py-2 text-xs text-slate-500">Sin resultados</div>
                      )}
                      {!orgLoading &&
                        orgResults.map((o) => (
                          <div
                            key={o.id}
                            className="px-3 py-2 text-sm hover:bg-slate-100 cursor-pointer"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              selectOrganization(o);
                            }}
                          >
                            {o.display || o.name}
                          </div>
                        ))}
                    </div>
                  )}
                </div>
                {!selectedOrg && orgName.trim() && (
                  <div className="mt-2 text-xs text-emerald-700">
                    Organización nueva: se creará al guardar la operación.
                  </div>
                )}
              </label>

              <label className="text-sm">
                RUC *
                <Input
                  value={orgRuc}
                  onChange={(e) => setOrgRuc(e.target.value)}
                  placeholder="Ej: 80000000-1"
                  autoComplete="off"
                  required
                />
              </label>

              <label className="text-sm" ref={contactBoxRef}>
                Contacto *
                <div className="relative">
                  <Input
                    value={contactName}
                    onChange={handleContactInput}
                    onFocus={() => {
                      if ((selectedOrg && contacts.length) || contactResults.length) {
                        setContactOpen(true);
                      }
                    }}
                    placeholder="Escribí para buscar o crear…"
                    autoComplete="off"
                    spellCheck={false}
                    required
                  />
                  {contactOpen && (
                    <div className="absolute z-20 mt-1 w-full bg-white border rounded-lg shadow-lg max-h-64 overflow-auto">
                      {/* Si hay organización seleccionada, mostramos sus contactos filtrados */}
                      {selectedOrg ? (
                        <>
                          {filteredContacts.length === 0 && (
                            <div className="px-3 py-2 text-xs text-slate-500">Sin contactos</div>
                          )}
                          {filteredContacts.map((c) => (
                            <div
                              key={c.id}
                              className="px-3 py-2 text-sm hover:bg-slate-100 cursor-pointer"
                              onMouseDown={(e) => {
                                e.preventDefault();
                                selectContact(c);
                              }}
                            >
                              <div className="font-medium">{c.name}</div>
                              <div className="text-xs text-slate-500">
                                {c.email || "—"} {c.phone ? `· ${c.phone}` : ""}
                              </div>
                            </div>
                          ))}
                        </>
                      ) : (
                        // Si NO hay organización, usamos búsqueda global
                        <>
                          {contactLoading && (
                            <div className="px-3 py-2 text-xs text-slate-500">Buscando…</div>
                          )}
                          {!contactLoading && contactResults.length === 0 && debContact.trim().length >= 2 && (
                            <div className="px-3 py-2 text-xs text-slate-500">Sin resultados</div>
                          )}
                          {contactResults.map((c) => (
                            <div
                              key={c.id}
                              className="px-3 py-2 text-sm hover:bg-slate-100 cursor-pointer"
                              onMouseDown={(e) => {
                                e.preventDefault();
                                selectContact(c);
                              }}
                            >
                              <div className="font-medium">{c.name}</div>
                              <div className="text-xs text-slate-500">
                                {c.email || "—"} {c.phone ? `· ${c.phone}` : ""}
                              </div>
                            </div>
                          ))}
                        </>
                      )}
                    </div>
                  )}
                </div>
              </label>

              <div className="grid grid-cols-2 gap-2">
                <label className="text-sm">
                  Nro. de contacto *
                  <Input
                    value={contactPhone}
                    onChange={(e) => setContactPhone(e.target.value)}
                    placeholder="+595 ..."
                    required
                  />
                </label>
                <label className="text-sm">
                  Email de contacto *
                  <Input
                    type="email"
                    value={contactEmail}
                    onChange={(e) => setContactEmail(e.target.value)}
                    placeholder="correo@dominio.com"
                    required
                  />
                </label>
              </div>
            </div>
          </div>

          {/* Datos de operación */}
          <div className="atm-form-section">
            <div className="font-medium mb-2">Operación</div>
            <div className="grid gap-2">
              <label className="text-sm">
                Modo
                <Select value={modo} onChange={(e) => setModo(e.target.value)} required>
                  <option value="">—</option>
                  <option value="AEREO">AÉREO</option>
                  <option value="MARITIMO">MARÍTIMO</option>
                  <option value="TERRESTRE">TERRESTRE</option>
                  <option value="MULTIMODAL">MULTIMODAL</option>
                </Select>
              </label>

              <label className="text-sm">
                Tipo de carga
                <Select
                  value={clase}
                  onChange={(e) => setClase(e.target.value)}
                  required
                  disabled={!modo}
                >
                  {!modo && <option value="">Elegí modalidad…</option>}
                  {modo &&
                    (LOAD_TYPES[modo] || []).map((v) => (
                      <option key={v} value={v}>
                        {v}
                      </option>
                    ))}
                </Select>
              </label>

              <label className="text-sm">
                Origen
                <Input
                  value={origen}
                  onChange={(e) => handleOriginValue(e.target.value)}
                  onInput={(e) => handleOriginValue(e.target.value)}
                  list="origin-city-options"
                  placeholder="PY - ASU"
                  required
                />
                <datalist id="origin-city-options">
                  {cityOptions.map((c) => {
                    const country = countryByIso2.get(c.country_iso2);
                    const code =
                      c.city_code || (c.name ? c.name.slice(0, 3).toUpperCase() : "");
                    const value = `${c.country_iso2} - ${code}`;
                    const label = `${c.name}, ${country?.name || c.country_iso2}`;
                    return <option key={`${c.id}-${value}-${label}`} value={value} label={label} />;
                  })}
                </datalist>
              </label>
              <label className="text-sm">
                Destino
                <Input
                  value={destino}
                  onChange={(e) => handleDestinationValue(e.target.value)}
                  onInput={(e) => handleDestinationValue(e.target.value)}
                  list="destination-city-options"
                  placeholder="PY - ASU"
                  required
                />
                <datalist id="destination-city-options">
                  {cityOptions.map((c) => {
                    const country = countryByIso2.get(c.country_iso2);
                    const code =
                      c.city_code || (c.name ? c.name.slice(0, 3).toUpperCase() : "");
                    const value = `${c.country_iso2} - ${code}`;
                    const label = `${c.name}, ${country?.name || c.country_iso2}`;
                    return <option key={`${c.id}-${value}-${label}`} value={value} label={label} />;
                  })}
                </datalist>
              </label>

              {/* Campo visible y robusto */}
              <label className="atm-form-operation-type text-sm">
                Tipo de operación
                <Select
                  value={tipoOp}
                  onChange={(e) => {
                    setTipoOp(e.target.value);
                    setTipoOpManual(true);
                  }}
                  disabled={loadingParams}
                >
                  <option value="">—</option>
                  {tipoOperacionOptions.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label || opLabel(o.value)}
                    </option>
                  ))}
                </Select>
                <span className="text-xs text-slate-500">(editable)</span>
              </label>
            </div>
          </div>

          {/* Carga */}
          <div className="atm-form-section">
            <div className="font-medium mb-2">Carga</div>
            <div className="grid grid-cols-2 gap-2">
              <label className="text-sm col-span-2">
                Mercadería
                <Input
                  value={mercaderia}
                  onChange={(e) => setMercaderia(e.target.value)}
                  placeholder="Descripción"
                />
              </label>
              <label className="text-sm">
                Cantidad
                <Input
                  value={cantidad}
                  onChange={(e) => setCantidad(e.target.value)}
                  placeholder="Ej: 10"
                />
              </label>
              <label className="text-sm">
                Unidad
                <Select value={unidad} onChange={(e) => setUnidad(e.target.value)} disabled={isFcl}>
                  {isFcl ? (
                    <option value="Contenedores">Contenedores</option>
                  ) : (
                    <>
                      <option value="Bultos">Bultos</option>
                      <option value="Cajas">Cajas</option>
                      <option value="Pallets">Pallets</option>
                    </>
                  )}
                </Select>
              </label>

              {isFcl && (
                <div className="col-span-2 bg-white border rounded-lg p-2">
                  <div className="text-sm font-medium mb-2">Contenedores</div>
                  <div className="grid gap-2">
                    {(containerRows || []).map((r, idx) => (
                      <div key={`cntr-${idx}`} className="grid grid-cols-[1fr_110px_auto] gap-2 items-end">
                        <label className="text-sm">
                          Tipo de contenedor
                          <Select value={r.type || ""} onChange={(e) => setContainerRow(idx, "type", e.target.value)}>
                            <option value="">Elegir...</option>
                            {CONTAINER_TYPES.map((t) => (
                              <option key={t.value} value={t.value}>{t.label}</option>
                            ))}
                          </Select>
                        </label>
                        <label className="text-sm">
                          Cantidad
                          <Input value={r.qty || ""} onChange={(e) => setContainerRow(idx, "qty", e.target.value)} placeholder="1" />
                        </label>
                        <button
                          type="button"
                          className="px-2 py-1 text-sm rounded border hover:bg-slate-50"
                          onClick={() => removeContainerRow(idx)}
                        >
                          Quitar
                        </button>
                      </div>
                    ))}
                    <div>
                      <button
                        type="button"
                        className="px-3 py-1.5 text-sm rounded border border-dashed"
                        onClick={addContainerRow}
                      >
                        + Agregar contenedor
                      </button>
                    </div>
                  </div>
                </div>
              )}
              <label className="text-sm">
                Peso (kg)
                <Input value={peso} onChange={(e) => setPeso(e.target.value)} placeholder="Ej: 2500" />
              </label>
              <label className="text-sm">
                Volumen (m³)
                <Input value={volumen} onChange={(e) => setVolumen(e.target.value)} placeholder="Ej: 12.5" />
              </label>
            </div>
          </div>

          {/* CRM */}
          <div className="atm-form-section">
            <div className="font-medium mb-2">CRM</div>
            <div className="grid gap-2">
              <label className="text-sm">
                Etapa del pipeline
                <Select
                  value={stageId || ""}
                  onChange={(e) => setStageId(Number(e.target.value) || null)}
                  required
                >
                  {stages?.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </Select>
              </label>

              <label className="text-sm">
                Unidad de negocio
                <Select
                  value={businessUnitId || ""}
                  onChange={(e) => setBusinessUnitId(e.target.value)}
                  required
                >
                  <option value="">—</option>
                  {businessUnits.map((bu) => (
                    <option key={bu.id} value={bu.id}>
                      {bu.name || `BU ${bu.id}`}
                    </option>
                  ))}
                </Select>
              </label>

              <label className="text-sm">
                Ejecutivo de cuenta *
                {(selectedOrg?.advisor_user_id || selectedOrg?.owner_user_id) ? (
                  <div>
                    <div className="w-full rounded-lg border bg-slate-100 px-3 py-2 text-sm text-slate-700">
                      {selectedOrg?.advisor_name || selectedOrg?.owner_user_name || "Ejecutivo de la organización"}
                    </div>
                    <div className="mt-1 text-xs text-slate-500">
                      Asignado automáticamente desde la organización.
                    </div>
                  </div>
                ) : (
                  <ExecSelect value={execId} onChange={setExecId} />
                )}
              </label>
            </div>
          </div>

          {/* Acciones */}
          <div className="atm-form-actions md:col-span-2 flex items-center justify-end gap-2 pt-2">
            {!canSave ? (
              <div className="mr-auto max-w-xl text-xs text-amber-700">
                Falta completar: {validationIssues.join(", ")}.
              </div>
            ) : null}
            <button
              type="button"
              className="atm-form-close px-3 py-2 text-sm rounded-lg border"
              onClick={onClose}
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="atm-form-submit px-3 py-2 text-sm rounded-lg text-white disabled:opacity-60"
            >
              {saving ? "Creando…" : "Crear operación"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
