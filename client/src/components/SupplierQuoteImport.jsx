import React, { useState } from "react";
import { FileSearch } from "lucide-react";
import pdfWorkerUrl from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url";
import { parseSupplierQuotePage, parseSupplierQuoteLogisticsPage } from "../utils/supplierQuotePdf.js";

const logisticsFields = [
  ["cant_bultos", "Cantidad de bultos"], ["peso_bruto", "Peso bruto (kg)"],
  ["peso_neto", "Peso neto (kg)"], ["bulto_largo_mm", "Largo embalaje (mm)"],
  ["bulto_ancho_mm", "Ancho embalaje (mm)"], ["bulto_alto_mm", "Alto embalaje (mm)"],
  ["vol_m3", "Volumen total (m³)"], ["valor_declarado_usd", "Valor declarado propuesto (USD)"],
];

export default function SupplierQuoteImport({ documents, fileUrl, disabled, currency, onConfirm }) {
  const pdfs = (documents || []).filter((file) => /\.pdf$/i.test(file.filename || ""));
  const [selectedId, setSelectedId] = useState("");
  const [draft, setDraft] = useState(null);
  const [logistics, setLogistics] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function readDocument() {
    const file = pdfs.find((entry) => String(entry.id) === selectedId);
    if (!file) return;
    setBusy(true);
    setError("");
    setDraft(null);
    setLogistics(null);
    try {
      const response = await fetch(fileUrl(file.url), { credentials: "include" });
      if (!response.ok) throw new Error("No se pudo abrir el PDF adjunto.");
      const bytes = await response.arrayBuffer();
      if (bytes.byteLength > 15 * 1024 * 1024) throw new Error("El PDF supera el límite de 15 MB.");
      const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
      if (typeof pdfWorkerUrl !== "string" || !pdfWorkerUrl) throw new Error("No se pudo iniciar el lector PDF.");
      pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
      const loadingTask = pdfjs.getDocument({ data: new Uint8Array(bytes) });
      const results = [];
      const logisticsResults = [];
      try {
        const document = await loadingTask.promise;
        for (let pageNumber = 1; pageNumber <= Math.min(document.numPages, 10); pageNumber += 1) {
          const page = await document.getPage(pageNumber);
          const content = await page.getTextContent();
          results.push(...parseSupplierQuotePage(content.items));
          logisticsResults.push(parseSupplierQuoteLogisticsPage(content.items));
        }
      } finally {
        await loadingTask.destroy();
      }
      if (!results.length) throw new Error("No se reconoció el cuadro de productos. Revisá el formato o cargá los ítems manualmente.");
      setDraft(results);
      setLogistics(logisticsResults.reduce((merged, page) => {
        for (const [key, value] of Object.entries(page)) {
          if (value && !merged[key]) merged[key] = value;
        }
        return merged;
      }, {}));
    } catch (cause) {
      setError(cause?.message || "No se pudo leer el PDF.");
    } finally {
      setBusy(false);
    }
  }

  function change(index, key, value) {
    setDraft((current) => current.map((item, position) => position === index ? { ...item, [key]: value } : item));
  }

  function changeLogistics(key, value) {
    setLogistics((current) => ({ ...current, [key]: value }));
  }

  function confirm(includeItems) {
    if (includeItems && (!draft?.length || draft.some((item) => !item.name.trim() || !(Number(item.quantity) > 0)))) return;
    onConfirm(includeItems ? draft : [], logistics);
    setDraft(null);
    setLogistics(null);
    setSelectedId("");
  }

  return (
    <div className="rounded border border-slate-200 bg-white p-3 text-sm">
      <div className="flex flex-wrap items-end gap-2">
        <label className="min-w-[240px] flex-1 text-slate-700">
          Cotización del proveedor
          <select className="mt-1 w-full rounded border border-slate-300 px-2 py-2" value={selectedId} disabled={disabled || busy} onChange={(event) => { setSelectedId(event.target.value); setDraft(null); setLogistics(null); setError(""); }}>
            <option value="">Seleccionar PDF adjunto</option>
            {pdfs.map((file) => <option key={file.id} value={file.id}>{file.display_name || file.filename}</option>)}
          </select>
        </label>
        <button type="button" className="inline-flex items-center gap-2 rounded border border-emerald-700 px-3 py-2 text-emerald-800 disabled:opacity-50" onClick={readDocument} disabled={disabled || busy || !selectedId}>
          <FileSearch size={16} /> {busy ? "Leyendo..." : "Leer ítems"}
        </button>
      </div>
      {!pdfs.length && <p className="mt-2 text-slate-500">Adjuntá primero la cotización PDF en Documentos.</p>}
      {error && <p role="alert" className="mt-2 text-red-700">{error}</p>}
      {draft && <div className="mt-3 space-y-3 border-t pt-3">
        {currency !== "USD" && <p className="text-amber-800">La oferta está en {currency}; el costo USD del proveedor no se copiará a la oferta.</p>}
        {draft.map((item, index) => <div key={index} className="grid gap-2 md:grid-cols-[minmax(180px,1fr)_100px_130px]">
          <label className="md:col-span-3">Producto
            <input className="mt-1 w-full rounded border px-2 py-1" value={item.name} onChange={(event) => change(index, "name", event.target.value)} />
          </label>
          <label>Descripción técnica
            <textarea className="mt-1 w-full rounded border px-2 py-1" rows={4} value={item.description} onChange={(event) => change(index, "description", event.target.value)} />
          </label>
          <label>Cantidad
            <input className="mt-1 w-full rounded border px-2 py-1" type="number" min="0.01" step="any" value={item.quantity} onChange={(event) => change(index, "quantity", event.target.value)} />
          </label>
          <label>Costo unit. USD
            <input className="mt-1 w-full rounded border px-2 py-1" type="number" min="0" step="any" value={item.unitCostUsd ?? ""} onChange={(event) => change(index, "unitCostUsd", event.target.value)} />
          </label>
        </div>)}
        {logistics && <div className="border-t pt-3">
          <h3 className="mb-2 font-semibold">Datos para cotizar el flete</h3>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {logisticsFields.map(([key, label]) => <label key={key}>{label}
              <input className="mt-1 w-full rounded border px-2 py-1" type="number" min="0" step="any" value={logistics[key] ?? ""} onChange={(event) => changeLogistics(key, event.target.value)} />
            </label>)}
          </div>
          <label className="mt-2 block">Instrucciones de carga / embalaje
            <textarea className="mt-1 w-full rounded border px-2 py-1" rows={2} value={logistics.instrucciones_carga || ""} onChange={(event) => changeLogistics("instrucciones_carga", event.target.value)} />
          </label>
        </div>}
        <div className="flex gap-2">
          <button type="button" className="rounded bg-emerald-700 px-3 py-2 text-white disabled:opacity-50" disabled={disabled || draft.some((item) => !item.name.trim() || !(Number(item.quantity) > 0))} onClick={() => confirm(true)}>Agregar ítems y datos</button>
          <button type="button" className="rounded border px-3 py-2 disabled:opacity-50" disabled={disabled || !logistics} onClick={() => confirm(false)}>Solo datos de flete</button>
          <button type="button" className="rounded border px-3 py-2" onClick={() => setDraft(null)}>Cancelar</button>
        </div>
        <p className="text-xs text-slate-500">El precio de venta no se completa. Revisá los ítems y guardá la oferta después de agregarlos.</p>
      </div>}
    </div>
  );
}
