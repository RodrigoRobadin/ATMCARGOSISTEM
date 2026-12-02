import React, { useEffect, useState } from "react";
import { FileText, ImagePlus, Trash2 } from "lucide-react";
import { api } from "../../api";
import { isRpDoor } from "./doorTechnicalModel.js";

const FIELD_GROUPS = [
  { title: "Identificación", fields: [
    ["responsible_name", "Responsable del cliente"],
    ["responsible_department", "Departamento"],
    ["door_identification", "Identificación de la puerta (sector/número)"],
    ["rayflex_representative", "Representante Rayflex"],
  ] },
  { title: "Vano y motor", fields: [
    ["opening_width_mm", "Ancho vano libre (mm)"], ["opening_height_mm", "Alto vano libre (mm)"],
    ["motor_side", "Lado del motor", ["Izquierdo", "Derecho"]],
    ["mount_type", "Tipo de montaje", ["Superpuesta", "Otro"]],
    ["panel_side", "Lado del panel", ["Izquierdo", "Derecho"]],
    ["control_panel", "Panel de control", ["WU", "FUZ (220V monofásico)"]],
    ["supply_voltage", "Alimentación WU", ["220V trifásico", "380V trifásico", "440V trifásico"]],
    ["motor_frequency_hz", "Frecuencia motor", ["50 Hz", "60 Hz"]],
    ["panel_distance_mm", "Distancia panel-puerta (mm)"],
    ["total_height_mm", "Alto total / pie derecho (mm)"],
  ] },
  { title: "Activadores y seguridad", fields: [
    ["button_count", "Botoneras (cantidad)"], ["wall_pull_count", "Tiradores de pared (cantidad)"],
    ["ceiling_pull_count", "Tiradores de techo (cantidad)"], ["radar_count", "Radar (cantidad)"],
    ["remote_count", "Controles remotos (cantidad)"], ["remote_channels", "Canales", ["1", "2", "4"]],
    ["induction_loop", "Lazo de inducción", ["No", "Simple", "Temporizado"]],
    ["induction_delay_seconds", "Tiempo del lazo (seg)"],
    ["photocell_lines", "Líneas de fotocélula (cantidad)"],
    ["pedestal_distance_mm", "Distancia pedestal-puerta (mm)"],
    ["contact_rubber", "Goma de contacto", ["Sí", "No"]],
    ["pressure", "Presión positiva/negativa", ["Sí", "No"]],
    ["pressure_intensity", "Intensidad de presión"],
  ] },
  { title: "Lona y visor", fields: [
    ["canvas_type", "Tipo de manta", ["X-Force (azul)", "Vinil 900g", "Otra"]],
    ["canvas_color", "Color"], ["vision_lines", "Líneas de visor", ["Sí", "No"]],
    ["vision_count", "Cantidad de líneas con visor"],
    ["vision_material", "Tipo de visor", ["Cristal", "Microperforado"]],
  ] },
  { title: "Accesorios e instalación", fields: [
    ["factory_order_number", "Número de orden de fábrica"],
    ["cylinder_cover", "Capa de cilindro", ["Sí", "No"]],
    ["motor_cover", "Capa de motor", ["Sí", "No"]],
    ["column_cover", "Capa de columna", ["Sí", "No"]],
    ["finish", "Acabado", ["Galvanizado", "Inox 430", "Inox 304", "Pintado"]],
    ["finish_color", "Color del acabado"],
    ["interlock", "Enclavamiento", ["Sí", "No"]],
    ["interlock_type", "Tipo de enclavamiento", ["Simple", "Inteligente"]],
    ["interlock_partner", "Enclavamiento con"],
    ["interlock_distance_mm", "Distancia enclavamiento (mm)"],
    ["opening_type", "Tipo de vano", ["Mampostería", "Metal", "Panel aislante", "Otro"]],
    ["opening_detail", "Detalle del vano"],
    ["opening_thickness_mm", "Espesor (mm)"],
    ["interferences", "Interferencias", ["Sí", "No"]],
    ["interference_detail", "Detalle de interferencias"],
    ["electrical_point_briefed", "Cliente informado del punto de energía", ["Sí", "No"]],
    ["interference_briefed", "Cliente informado de interferencias", ["Sí", "No"]],
  ] },
];

async function openDoorAttachment(doorId, attachmentId) {
  const { data } = await api.get(`/service/doors/${doorId}/technical/attachments/${attachmentId}`, { responseType: "blob" });
  const url = URL.createObjectURL(data);
  const link = document.createElement("a");
  link.href = url;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60000);
}

function PhotoPreview({ doorId, attachment }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    let live = true;
    let objectUrl;
    api.get(`/service/doors/${doorId}/technical/attachments/${attachment.id}`, { responseType: "blob" })
      .then(({ data }) => {
        objectUrl = URL.createObjectURL(data);
        if (live) setUrl(objectUrl);
        else URL.revokeObjectURL(objectUrl);
      })
      .catch(() => {});
    return () => { live = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [doorId, attachment.id]);
  return url ? <img src={url} alt={`Foto ${attachment.slot} del equipo`} className="h-20 w-28 object-cover" /> : null;
}

function PendingPhotoPreview({ file }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    const objectUrl = URL.createObjectURL(file);
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [file]);
  return url ? <img src={url} alt={`Vista previa de ${file.name}`} className="h-20 w-28 object-cover" /> : null;
}

export default function DoorTechnicalPanel({ door, sheet, onSheetChange, onClearSheet, attachments = [], pendingPdf, setPendingPdf, pendingPhotos = [], setPendingPhotos, onRemoveAttachment, onSave, saving = false }) {
  const doorId = door?.id;
  const photos = attachments.filter((item) => item.kind === "photo");
  const pdf = attachments.find((item) => item.kind === "technical_sheet");
  const showRp = isRpDoor(door?.modelo) || Object.keys(sheet || {}).length > 0;
  const update = (key, value) => onSheetChange({ ...sheet, [key]: value });

  return (
    <details className="mt-4 border-t pt-3" open={Boolean(onSave) || undefined}>
      <summary className="cursor-pointer text-sm font-semibold text-slate-800">Ficha técnica y fotos (opcional)</summary>
      <div className="mt-3 space-y-5">
        <div className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
          <div><span className="text-xs text-slate-500">Empresa</span><div>{door?.org_name || "Seleccioná la organización"}</div></div>
          <div><span className="text-xs text-slate-500">RUC</span><div>{door?.org_ruc || "-"}</div></div>
          <div><span className="text-xs text-slate-500">Teléfono</span><div>{door?.org_phone || "-"}</div></div>
          <div><span className="text-xs text-slate-500">Dirección</span><div>{door?.org_address || "-"}</div></div>
          <div><span className="text-xs text-slate-500">Sucursal</span><div>{door?.org_branch_name || "Sin sucursal"}</div></div>
          <div><span className="text-xs text-slate-500">Puerta</span><div>{[door?.sector, door?.nombre, door?.placa_id].filter(Boolean).join(" · ") || "-"}</div></div>
        </div>

        {showRp && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="text-sm font-semibold text-emerald-800">Ficha técnica RP</div>
              {Object.keys(sheet || {}).length > 0 && onClearSheet && (
                <button type="button" className="text-xs text-red-700 underline" onClick={onClearSheet}>Borrar datos de la ficha</button>
              )}
            </div>
            {FIELD_GROUPS.map((group) => (
              <section key={group.title} className="space-y-2">
                <h3 className="border-b pb-1 text-xs font-semibold text-slate-600">{group.title}</h3>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {group.fields.map(([key, label, options]) => (
                    <label key={key} className="min-w-0 space-y-1 text-xs text-slate-600">
                      <span className="block">{label}</span>
                      {options ? (
                        <select className="w-full rounded border bg-white px-2 py-1.5 text-sm text-slate-800" value={sheet?.[key] || ""} onChange={(event) => update(key, event.target.value)}>
                          <option value="">Sin especificar</option>
                          {options.map((option) => <option key={option} value={option}>{option}</option>)}
                        </select>
                      ) : (
                        <input className="w-full rounded border px-2 py-1.5 text-sm text-slate-800" value={sheet?.[key] || ""} onChange={(event) => update(key, event.target.value)} />
                      )}
                    </label>
                  ))}
                </div>
              </section>
            ))}
            <label className="block space-y-1 text-xs text-slate-600">
              <span className="block">Observaciones</span>
              <textarea rows={3} className="w-full rounded border px-2 py-1.5 text-sm text-slate-800" value={sheet?.notes || ""} onChange={(event) => update("notes", event.target.value)} />
            </label>
          </div>
        )}

        <section className="space-y-2 border-t pt-3">
          <div className="flex items-center gap-2 text-sm font-semibold"><FileText size={16} /> Ficha adjunta (máximo 1 PDF)</div>
          {pdf && <div className="flex flex-wrap items-center gap-2 text-sm">
            <button type="button" className="text-emerald-700 underline" onClick={() => openDoorAttachment(doorId, pdf.id).catch(() => alert("No se pudo abrir la ficha adjunta"))}>{pdf.original_name}</button>
            {onRemoveAttachment && <button type="button" title="Quitar ficha" aria-label="Quitar ficha" onClick={() => onRemoveAttachment(pdf)}><Trash2 size={15} /></button>}
          </div>}
          {pendingPdf && <div className="text-sm">{pendingPdf.name} <button type="button" className="text-red-700 underline" onClick={() => setPendingPdf(null)}>Quitar</button></div>}
          {!pdf && !pendingPdf && <input type="file" accept="application/pdf,.pdf" aria-label="Adjuntar ficha técnica PDF" onChange={(event) => setPendingPdf(event.target.files?.[0] || null)} />}
        </section>

        <section className="space-y-2 border-t pt-3">
          <div className="flex items-center gap-2 text-sm font-semibold"><ImagePlus size={16} /> Fotos del equipo ({photos.length + pendingPhotos.length}/2)</div>
          <div className="flex flex-wrap gap-3">
            {photos.map((photo) => <div key={photo.id} className="space-y-1 text-xs">
              <PhotoPreview doorId={doorId} attachment={photo} />
              <div><button type="button" className="text-emerald-700 underline" onClick={() => openDoorAttachment(doorId, photo.id).catch(() => alert("No se pudo abrir la foto"))}>Ver foto {photo.slot}</button>
                {onRemoveAttachment && <button type="button" className="ml-2 text-red-700" onClick={() => onRemoveAttachment(photo)}>Quitar</button>}</div>
            </div>)}
            {pendingPhotos.map((photo, index) => <div key={`${photo.name}-${index}`} className="text-xs">
              <PendingPhotoPreview file={photo} />
              <div>{photo.name} <button type="button" className="text-red-700 underline" onClick={() => setPendingPhotos(pendingPhotos.filter((_, at) => at !== index))}>Quitar</button></div>
            </div>)}
          </div>
          {photos.length + pendingPhotos.length < 2 && <input type="file" accept="image/jpeg,image/png,image/webp" multiple aria-label="Agregar fotos del equipo"
            onChange={(event) => {
              const chosen = Array.from(event.target.files || []);
              if (chosen.length + photos.length + pendingPhotos.length > 2) return alert("Se permiten hasta dos fotos por equipo");
              setPendingPhotos([...pendingPhotos, ...chosen]);
              event.target.value = "";
            }} />}
        </section>
        {onSave && <div className="flex justify-end"><button type="button" className="btn btn-primary" disabled={saving} onClick={onSave}>{saving ? "Guardando..." : "Guardar ficha y fotos"}</button></div>}
      </div>
    </details>
  );
}
