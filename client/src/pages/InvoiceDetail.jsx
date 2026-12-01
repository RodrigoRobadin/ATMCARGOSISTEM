// client/src/pages/InvoiceDetail.jsx
import React, { useEffect, useState } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { api } from '../api';
import CustomerReceiptModal from '../components/CustomerReceiptModal.jsx';
import FiscalStatusPanel from '../components/FiscalStatusPanel.jsx';

function formatApiError(err, fallback) {
  const data = err?.response?.data;
  if (Array.isArray(data?.details) && data.details.length) {
    return `${data.error || fallback}\n\n- ${data.details.join('\n- ')}`;
  }
  return data?.error || fallback;
}

const statusStyles = {
  borrador: { label: 'Borrador', cls: 'bg-gray-100 text-gray-700' },
  emitida: { label: 'Emitida', cls: 'bg-blue-100 text-blue-700' },
  pago_parcial: { label: 'Pago parcial', cls: 'bg-yellow-100 text-yellow-700' },
  pagada: { label: 'Pagada', cls: 'bg-green-100 text-green-700' },
  anulada: { label: 'Anulada', cls: 'bg-red-100 text-red-700' },
  vencida: { label: 'Vencida', cls: 'bg-orange-100 text-orange-700' },
};

const fmtMoney = (v, currency = 'USD') =>
  new Intl.NumberFormat('es-PY', { style: 'currency', currency }).format(
    Number(v || 0),
  );
const fmtDate = (v) => (v ? new Date(v).toLocaleDateString('es-PY') : '?"');
const openReceiptPdf = async (id) => {
  try {
    const res = await api.get(`/invoices/receipts/${id}/pdf`, { responseType: 'blob' });
    const url = URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }));
    window.open(url, '_blank');
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  } catch (e) {
    console.error('Error loading receipt PDF', e);
    alert(e?.response?.data?.error || 'No se pudo abrir el PDF del recibo');
  }
};

// Recalcula totales/saldo desde ítems si los campos vienen en 0
function computeDerivedTotals(inv = {}) {
  const items = Array.isArray(inv.items) ? inv.items : [];
  let subItems = 0;
  let taxItems = 0;
  items.forEach((it) => {
    const qty = Number(it.quantity ?? it.qty ?? 1) || 0;
    const price = Number(it.unit_price ?? it.price ?? 0) || 0;
    const sub = Number(it.subtotal ?? qty * price) || 0;
    subItems += sub;
    const rate = Number(it.tax_rate ?? it.rate ?? inv.tax_rate ?? 0) || 0;
    taxItems += sub * (rate / 100);
  });
  const calcSubtotal = Number(inv.subtotal) > 0 ? Number(inv.subtotal) : subItems;
  const calcTax = Number(inv.tax_amount) > 0 ? Number(inv.tax_amount) : taxItems;
  const totalRaw = Number(inv.total_amount ?? inv.total ?? 0);
  const calcTotal = totalRaw > 0 ? totalRaw : Math.max(0, calcSubtotal + calcTax);
  const creditedCalc = Number(inv.credited_total ?? 0);
  const paidCalc = Number(inv.paid_amount ?? inv.paid ?? inv.payments_total ?? 0);
  const calcNetTotal =
    Number(inv.net_total_amount ?? inv.net_total ?? 0) > 0
      ? Number(inv.net_total_amount ?? inv.net_total ?? 0)
      : Math.max(0, calcTotal - creditedCalc);
  let calcPending =
    inv.net_balance !== undefined && inv.net_balance !== null
      ? Number(inv.net_balance)
      : inv.balance !== undefined && inv.balance !== null
      ? Number(inv.balance)
      : Math.max(0, calcNetTotal - paidCalc);
  if (calcPending <= 0 && calcTotal > 0 && paidCalc < calcTotal &&
      !String(inv.cancellation_reason || '').startsWith('Factura aprobada en FactPy tras descarte')) {
    calcPending = Math.max(0, calcNetTotal - paidCalc);
  }
  return {
    ...inv,
    calcSubtotal,
    calcTax,
    calcTotal,
    calcNetTotal,
    calcPending,
    creditedCalc,
    paidCalc,
  };
}

export default function InvoiceDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [invoice, setInvoice] = useState(null);
  const [loading, setLoading] = useState(true);
  const [showPayment, setShowPayment] = useState(false);
  const [showCreditModal, setShowCreditModal] = useState(false);
  const [viewingCredit, setViewingCredit] = useState(null);
  const [creditNotes, setCreditNotes] = useState([]);
  const [fiscalState, setFiscalState] = useState(null);
  const [fiscalVersion, setFiscalVersion] = useState(0);
  const [mockScenario, setMockScenario] = useState('approved');

  useEffect(() => {
    loadInvoice();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  async function loadInvoice() {
    setLoading(true);
    try {
      const { data } = await api.get(`/invoices/${id}`);
      setInvoice(computeDerivedTotals(data));
      loadCreditNotes(id);
    } catch (e) {
      console.error('Error loading invoice', e);
      alert(e.response?.data?.error || 'No se pudo cargar la factura');
      navigate('/invoices');
    } finally {
      setLoading(false);
    }
  }

  async function loadCreditNotes(invoiceId) {
    try {
      const { data } = await api.get(`/invoices/${invoiceId}/credit-notes`);
      setCreditNotes(data || []);
    } catch (e) {
      console.error('Error loading credit notes', e);
    }
  }

  async function handleIssue() {
    if (!invoice) return;
    try {
      if (invoice.fiscal_mode === 'electronic') {
        const { data } = await api.get(`/invoices/${invoice.id}/fiscal-validation`);
        if (!data.valid) return alert((data.errors || []).join('\n'));
      }
      if (!confirm(invoice.fiscal_mode === 'electronic'
        ? fiscalState?.environment === 'production'
          ? '¿Enviar esta factura electrónica REAL a FactPy Producción? Esta acción reserva un número fiscal.'
          : '¿Enviar esta factura electrónica al ambiente de prueba?'
        : `¿Emitir la factura ${invoice.invoice_number}?`)) return;
      await api.post(`/invoices/${invoice.id}/issue`, invoice.fiscal_mode === 'electronic' ? { mock_scenario: mockScenario } : {});
      if (invoice.fiscal_mode === 'electronic') setFiscalVersion((value) => value + 1);
      await loadInvoice();
      alert(invoice.fiscal_mode === 'electronic' ? 'Envío iniciado. Consultá el estado fiscal antes de cobrar.' : 'Factura emitida');
    } catch (e) {
      console.error('Error issuing invoice', e);
      alert(formatApiError(e, 'No se pudo emitir'));
    }
  }

  async function handleCancel() {
    if (!invoice) return;
    const reason = prompt('Motivo de anulación:');
    if (!reason) return;
    try {
      const { data } = await api.post(`/invoices/${invoice.id}/cancel`, { reason });
      if (invoice.fiscal_mode === 'electronic') setFiscalVersion((value) => value + 1);
      await loadInvoice();
      alert(invoice.fiscal_mode !== 'electronic' ? 'Factura anulada' : data.status === 'approved'
        ? 'Factura cancelada por FactPy y actualizada en el CRM.'
        : data.status === 'rejected' ? `FactPy rechazó la cancelación: ${data.message || 'Sin motivo informado'}`
        : `No se confirmó el resultado de FactPy: ${data.message || 'resultado incierto'}. Revisá el evento antes de volver a intentar.`);
    } catch (e) {
      console.error('Error canceling invoice', e);
      alert(e.response?.data?.error || 'No se pudo anular');
    }
  }

  async function handleDelete() {
    if (!invoice) return;
    if (!confirm(`¿Eliminar la factura ${invoice.invoice_number}?`)) return;
    try {
      await api.delete(`/invoices/${invoice.id}`);
      alert('Factura eliminada');
      navigate('/invoices');
    } catch (e) {
      console.error('Error deleting invoice', e);
      alert(e.response?.data?.error || 'No se pudo eliminar');
    }
  }

  async function handleDiscardRejected() {
    if (!invoice || !confirm('¿Descartar este borrador rechazado? No se enviará ninguna cancelación fiscal. El historial del rechazo se conservará y los ítems podrán facturarse de nuevo.')) return;
    try {
      await api.post(`/invoices/${invoice.id}/discard-rejected`, { confirm_rejected_document: true });
      await loadInvoice();
      setFiscalVersion((value) => value + 1);
    } catch (e) {
      alert(e.response?.data?.error || 'No se pudo descartar el borrador rechazado');
    }
  }

  async function handleReconcileDiscarded() {
    if (!invoice || !fiscalState) return;
    const replacementId = Number(prompt('ID de la factura electrónica que reemplazó esta venta (por ejemplo, 120):'));
    if (!Number.isSafeInteger(replacementId) || replacementId <= 0) return;
    const number = prompt('Confirmá el número aprobado en FactPy:', fiscalState.document_number || '');
    const cdc = prompt('Confirmá el CDC aprobado en FactPy:', fiscalState.provisional_cdc || '');
    if (!number || !cdc || !confirm(`¿Regularizar ${number} con CDC ${cdc} y reemplazo ID ${replacementId}? La factura original seguirá sin saldo; solo se habilitará una nota de crédito total.`)) return;
    try {
      await api.post(`/invoices/${invoice.id}/reconcile-discarded`, {
        expected_number: number.trim(), expected_cdc: cdc.trim(), replacement_invoice_id: replacementId,
        confirm_reconciliation: true,
      });
      setFiscalVersion((value) => value + 1);
      await loadInvoice();
    } catch (error) {
      alert(formatApiError(error, 'No se pudo regularizar la factura'));
    }
  }

  async function handlePdf() {
    if (!invoice) return;
    try {
      const res = await api.get(`/invoices/${invoice.id}/pdf`, { responseType: 'blob' });
      const file = new Blob([res.data], { type: 'application/pdf' });
      const url = window.URL.createObjectURL(file);
      window.open(url, '_blank');
    } catch (e) {
      console.error('Error downloading PDF', e);
      alert(e.response?.data?.error || 'No se pudo descargar el PDF');
    }
  }
  // Derivados (ya calculados en computeDerivedTotals)
  const subtotalCalc = Number(invoice?.calcSubtotal ?? invoice?.subtotal ?? 0);
  const taxCalc = Number(invoice?.calcTax ?? invoice?.tax_amount ?? 0);
  const totalCalc = Number(invoice?.calcTotal ?? invoice?.total_amount ?? 0);
  const availableCredit = Math.max(0, totalCalc - Number(invoice?.credited_total || 0));
  const creditedCalc = Number(invoice?.creditedCalc ?? invoice?.credited_total ?? 0);
  const paidCalc = Number(invoice?.paidCalc ?? invoice?.paid_amount ?? invoice?.paid ?? 0);
  const hasReceipts = (invoice?.receipts || []).length > 0 || paidCalc > 0;
  const netTotalDisplay = Number(
    invoice?.calcNetTotal ??
    invoice?.net_total_amount ??
    Math.max(0, totalCalc - creditedCalc)
  );
  const pendingCalc = Number(
    invoice?.calcPending ??
    invoice?.net_balance ??
    invoice?.balance ??
    Math.max(0, netTotalDisplay - paidCalc)
  );  const currencyCode = invoice?.currency_code || 'USD';
  const money = (v) => fmtMoney(v, currencyCode);




  if (loading) return <div className="p-6">Cargando factura...</div>;
  if (!invoice) return <div className="p-6">No se encontró la factura</div>;

  const status = statusStyles[invoice.status] || statusStyles.borrador;

  const isCreditCanceled =
    invoice.status === 'anulada' &&
    (invoice.canceled_by_credit_note_id ||
      String(invoice.cancellation_reason || '').toLowerCase().startsWith('anulada por nota de credito'));
  const recoveredDiscarded = invoice.status === 'anulada' &&
    String(invoice.cancellation_reason || '').startsWith('Factura aprobada en FactPy tras descarte');
  const pendingReconciliation = invoice.status === 'anulada' &&
    invoice.cancellation_reason === 'Borrador descartado tras rechazo fiscal';

  return (
    <div className="p-6 space-y-6">
      {isCreditCanceled && (
        <div className="p-3 border border-amber-300 bg-amber-50 text-amber-800 rounded">
          Factura anulada por nota de crédito{invoice.cancellation_reason ? `: ${invoice.cancellation_reason}` : ''}
          {invoice.canceled_by_credit_note_id ? ` (NC ID: ${invoice.canceled_by_credit_note_id})` : ''}
        </div>
      )}
      {pendingReconciliation && (
        <div className="p-3 border border-amber-300 bg-amber-50 text-amber-800 rounded">
          Borrador descartado en el CRM. Verificá el estado real en FactPy antes de considerar inexistente este comprobante.
        </div>
      )}
      {recoveredDiscarded && (
        <div className="p-3 border border-amber-300 bg-amber-50 text-amber-800 rounded">
          Aprobada en FactPy, reemplazada localmente. Esta factura no genera saldo en el CRM.
          {!creditNotes.some((note) => note.status === 'emitida') && ' Pendiente de nota de crédito total.'}
        </div>
      )}
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="text-sm text-slate-500">
            <Link to="/invoices" className="hover:underline">
              ← Volver a facturas
            </Link>
          </div>
          <h1 className="text-2xl font-bold text-slate-800">{invoice.invoice_number}</h1>
          <div className="flex items-center gap-3 mt-2">
            <span className={`px-2 py-1 rounded text-xs font-medium ${status.cls}`}>
              {status.label}
            </span>
            <span className="text-sm text-slate-500">
              {invoice.status === 'borrador' ? 'Borrador' : `Emitida: ${fmtDate(invoice.issue_date)}`} | Vence: {fmtDate(invoice.due_date)}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {invoice.status === 'borrador' && (invoice.fiscal_mode !== 'electronic' || fiscalState?.status === 'draft') && (
            <>
              {invoice.fiscal_mode === 'electronic' && fiscalState?.environment === 'mock' &&
                <select aria-label="Escenario de prueba" title="Escenario de prueba" className="btn border border-slate-300" value={mockScenario}
                  onChange={(event) => setMockScenario(event.target.value)}>
                  <option value="approved">Aprobación</option>
                  <option value="rejected">Rechazo</option>
                  <option value="delayed">Demora</option>
                  <option value="uncertain">Respuesta incierta</option>
                  <option value="network_error">Error de red</option>
                </select>}
              <button onClick={handleIssue} className="btn bg-blue-600 text-white hover:bg-blue-700">
                {invoice.fiscal_mode === 'electronic' ? 'Enviar a FactPy' : 'Emitir'}
              </button>
              {invoice.fiscal_mode !== 'electronic' && <button
                onClick={handleDelete}
                className="btn bg-red-600 text-white hover:bg-red-700"
              >
                Eliminar
              </button>}
            </>
          )}
          {invoice.status === 'borrador' && invoice.fiscal_mode === 'electronic' && fiscalState?.status === 'rejected' && (
            <button onClick={handleDiscardRejected} className="btn border border-amber-500 text-amber-800">
              Descartar borrador rechazado
            </button>
          )}
          {pendingReconciliation && invoice.fiscal_mode === 'electronic' && fiscalState?.provisional_cdc && (
            <button onClick={handleReconcileDiscarded} className="btn border border-amber-500 text-amber-800">
              Regularizar aprobación fiscal
            </button>
          )}
          {recoveredDiscarded && !hasReceipts && creditNotes.length === 0 && (
            <button onClick={() => setShowCreditModal(true)} className="btn bg-amber-600 text-white hover:bg-amber-700">
              Nota de crédito total
            </button>
          )}
          {(invoice.status === 'emitida' || invoice.status === 'pago_parcial' || invoice.status === 'pagada') && (
            <>
              <button
                onClick={() => setShowPayment(true)}
                className="btn bg-green-600 text-white hover:bg-green-700"
              >
                Registrar pago
              </button>
              <button onClick={handleCancel} disabled={invoice.fiscal_mode === 'electronic' && Boolean(fiscalState?.cancellation)} className="btn border border-slate-300 disabled:opacity-50">
                Anular
              </button>
              <button
                onClick={() => {
                  if (hasReceipts) {
                    alert('No se puede crear nota de crédito: la factura ya tiene recibos.');
                    return;
                  }
                  setShowCreditModal(true);
                }}
                className="btn bg-amber-600 text-white hover:bg-amber-700 disabled:opacity-60"
                disabled={hasReceipts}
                title={hasReceipts ? 'Bloqueado: ya hay recibos registrados' : 'Crear nota de crédito'}
              >
                Nota de crédito
              </button>
            </>
          )}
          {invoice.fiscal_mode !== 'electronic' && <button
            onClick={handlePdf}
            className="btn bg-amber-600 text-white hover:bg-amber-700"
          >
            Descargar PDF
          </button>}
        </div>
      </div>

      {invoice.fiscal_mode === 'electronic' &&
        <FiscalStatusPanel key={fiscalVersion} type="invoice" id={invoice.id} onState={setFiscalState} onRefresh={loadInvoice} />}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white border rounded-lg p-4 space-y-1">
          <h3 className="font-semibold">Cliente</h3>
          <div className="text-sm text-slate-700">{invoice.organization_name}</div>
          <div className="text-sm text-slate-500">
            Doc: {invoice.customer_doc || invoice.organization_ruc || '-'} · {invoice.customer_doc_type || '-'}
          </div>
          <div className="text-sm text-slate-500">
            {invoice.customer_address || invoice.organization_address || '-'}
          </div>
          <div className="text-sm text-slate-500">
            {invoice.customer_email || 'Sin email'}
          </div>
        </div>
      <div className="bg-white border rounded-lg p-4 space-y-1">
        <h3 className="font-semibold">Totales</h3>
          <div className="flex justify-between text-sm">
            <span>Subtotal</span>
            <span className="font-medium">{money(subtotalCalc)}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span>Impuesto</span>
              <span className="font-medium">{money(taxCalc)}</span>
          </div>
          <div className="flex justify-between text-base font-semibold text-slate-800">
            <span>Total</span>
            <span>{money(totalCalc)}</span>
          </div>
          <div className="flex justify-between text-sm">
            <span>Notas de crédito</span>
            <span className="font-medium text-amber-700">
              {money(creditedCalc)}
            </span>
          </div>
          <div className="flex justify-between text-sm font-semibold text-slate-800">
            <span>Total neto</span>
            <span>{money(netTotalDisplay)}</span>
          </div>
          <div className="flex justify-between text-sm text-slate-600">
            <span>Pagado</span>
            <span>{money(paidCalc)}</span>
          </div>
          <div className="flex justify-between text-sm text-orange-600">
            <span>Saldo</span>
            <span className="font-semibold">
              {money(pendingCalc)}
            </span>
          </div>
      </div>
      </div>

      <div className="bg-white border rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b font-semibold">Ítems</div>
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left">
            <tr>
              <th className="px-4 py-2">Descripción</th>
              <th className="px-4 py-2 w-20">Cant.</th>
              <th className="px-4 py-2 w-32">Precio</th>
              <th className="px-4 py-2 w-32">Subtotal</th>
            </tr>
          </thead>
          <tbody>
            {(invoice.items || []).map((it) => (
              <tr key={it.id} className="border-t">
                <td className="px-4 py-2">{it.description || '—'}</td>
                <td className="px-4 py-2">{it.quantity}</td>
                <td className="px-4 py-2">{money(it.unit_price)}</td>
                <td className="px-4 py-2 font-medium">{money(it.subtotal)}</td>
              </tr>
            ))}
            {(!invoice.items || invoice.items.length === 0) && (
              <tr>
                <td className="px-4 py-3 text-center text-slate-500" colSpan={4}>
                  Sin ítems
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="bg-white border rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b flex items-center justify-between">
          <span className="font-semibold">Pagos</span>
          {(invoice.status === 'emitida' || invoice.status === 'pago_parcial') && (
            <button
              onClick={() => setShowPayment(true)}
              className="text-sm px-3 py-1 bg-green-600 text-white rounded hover:bg-green-700"
            >
              Registrar pago
            </button>
          )}
        </div>
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left">
            <tr>
              <th className="px-4 py-2">Fecha</th>
              <th className="px-4 py-2">N° recibo</th>
              <th className="px-4 py-2">Método</th>
              <th className="px-4 py-2">Referencia</th>
              <th className="px-4 py-2">Monto neto</th>
              <th className="px-4 py-2">Registrado por</th>
            </tr>
          </thead>
          <tbody>
            {(invoice.receipts || []).map((p) => (
              <tr key={p.id} className="border-t">
                <td className="px-4 py-2">{fmtDate(p.issue_date)}</td>
                <td className="px-4 py-2">
  {p.id ? (
    <button
      type="button"
      className="text-blue-600 hover:underline"
      onClick={() => openReceiptPdf(p.id)}
    >
      {p.receipt_number || '?"'}
    </button>
  ) : (
    p.receipt_number || '?"'
  )}
</td>
                <td className="px-4 py-2 capitalize">{p.payment_method}</td>
                <td className="px-4 py-2">{p.reference_number || '—'}</td>
                <td className="px-4 py-2 font-medium">{money(p.applied_net_amount ?? p.net_amount ?? p.amount)}</td>
                <td className="px-4 py-2">{p.issued_by_name || '—'}</td>
              </tr>
            ))}
            {(!invoice.receipts || invoice.receipts.length === 0) && (
              <tr>
                <td className="px-4 py-3 text-center text-slate-500" colSpan={6}>
                  Sin pagos registrados
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="bg-white border rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b flex items-center justify-between">
          <span className="font-semibold">Notas de crédito</span>
          {(invoice.status === 'emitida' || invoice.status === 'pago_parcial' || invoice.status === 'pagada') && (
            <button
              onClick={() => setShowCreditModal(true)}
              className="text-sm px-3 py-1 bg-amber-600 text-white rounded hover:bg-amber-700"
            >
              Nueva nota de crédito
            </button>
          )}
        </div>
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left">
            <tr>
              <th className="px-4 py-2">Número</th>
              <th className="px-4 py-2">Estado</th>
              <th className="px-4 py-2">Fecha</th>
              <th className="px-4 py-2 text-right">Monto neto</th>
              <th className="px-4 py-2 text-center">Acciones</th>
            </tr>
          </thead>
          <tbody>
            {(creditNotes || []).map((cn) => (
              <tr key={cn.id} className="border-t">
                <td className="px-4 py-2">{cn.credit_note_number}</td>
                <td className="px-4 py-2 capitalize">{cn.status}</td>
                <td className="px-4 py-2">{fmtDate(cn.issue_date)}</td>
                <td className="px-4 py-2 text-right font-medium">{money(cn.total_amount)}</td>
                <td className="px-4 py-2 text-center">
                  <button
                    className="text-xs px-2 py-1 bg-slate-600 text-white rounded hover:bg-slate-700"
                    onClick={() => setViewingCredit(cn.id)}
                  >
                    Ver
                  </button>
                </td>
              </tr>
            ))}
            {(!creditNotes || creditNotes.length === 0) && (
              <tr>
                <td className="px-4 py-3 text-center text-slate-500" colSpan={5}>
                  Sin notas de crédito
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {showPayment && (
        <CustomerReceiptModal
          invoice={invoice}
          onClose={() => setShowPayment(false)}
          onSuccess={async () => {
            setShowPayment(false);
            await loadInvoice();
          }}
        />
      )}

      {showCreditModal && (
        <CreditNoteModal
          invoice={invoice}
          availableCredit={availableCredit}
          fullOnly={recoveredDiscarded}
          onClose={() => setShowCreditModal(false)}
          onSuccess={async () => {
            setShowCreditModal(false);
            await loadInvoice();
          }}
        />
      )}

      {viewingCredit && (
        <CreditNoteViewModal
          creditNoteId={viewingCredit}
          onClose={() => setViewingCredit(null)}
          onRefresh={async () => {
            await loadInvoice();
          }}
        />
      )}
    </div>
  );
}

  function PaymentModal({ invoice, onClose, onSuccess }) {
  const money = (v) => fmtMoney(v, invoice?.currency_code || 'USD');
  // saldo pendiente con fallback (igual que en la tarjeta de totales)
    const subtotalP = Number(invoice?.calcSubtotal ?? invoice?.subtotal ?? 0);
    const taxP = Number(invoice?.calcTax ?? invoice?.tax_amount ?? 0);
    const totalRawP = Number(invoice?.calcTotal ?? invoice?.total_amount ?? invoice?.total ?? 0);
    const totalP = totalRawP > 0 ? totalRawP : Math.max(0, subtotalP + taxP);
    const creditedP = Number(invoice?.credited_total ?? 0);
    const paidP = Number(invoice?.paid_amount ?? invoice?.paid ?? 0);
    const netTotalP = Math.max(0, totalP - creditedP);
    let effectiveBalance = invoice?.calcPending ?? invoice?.net_balance ?? invoice?.balance;
  if (effectiveBalance === null || effectiveBalance === undefined) {
    effectiveBalance = netTotalP - paidP;
  }
  if (effectiveBalance <= 0 && totalP > 0 && paidP < totalP) {
    effectiveBalance = Math.max(0, netTotalP - paidP);
  }
  const [form, setForm] = useState({
    issue_date: new Date().toISOString().split('T')[0],
    amount: effectiveBalance.toFixed(2),
    currency: invoice?.currency_code || 'USD',
    payment_method: 'transferencia',
    bank_account: 'gs',
    retention_pct: 0,
    reference_number: '',
    notes: '',
  });
  const [saving, setSaving] = useState(false);
  const receiptPoint =
    (invoice?.invoice_number || '').split('-').slice(0, 2).join('-') || '';
  const retentionAmount =
    Math.max(0, (Number(form.amount) || 0) * (Number(form.retention_pct) || 0) / 100);
  const netAmount = Math.max(0, (Number(form.amount) || 0) - retentionAmount);

  async function handleSubmit(e) {
    e.preventDefault();
    if (!form.amount || Number(form.amount) <= 0) {
      alert('Ingrese un Monto neto válido');
      return;
    }
    if (Number(form.amount) - retentionAmount > effectiveBalance + 0.01) {
      alert('El Monto neto no puede ser mayor al saldo pendiente');
      return;
    }
    setSaving(true);
    try {
      await api.post(`/invoices/${invoice.id}/receipts`, {
        ...form,
        amount: Number(form.amount),
        currency: form.currency,
        bank_account: form.bank_account,
        retention_pct: Number(form.retention_pct) || 0,
        retention_amount: Number(retentionAmount.toFixed(2)),
        net_amount: Number(netAmount.toFixed(2)),
      });
      alert('Pago registrado');
      onSuccess();
    } catch (e) {
      console.error('Error registering payment', e);
      alert(e.response?.data?.error || 'No se pudo registrar el pago');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-black/30 flex items-center justify-center p-4 md:p-6 z-50">
      <div className="bg-white rounded-lg p-6 w-full max-w-md shadow-xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-bold">Registrar pago</h3>
          <button onClick={onClose} className="text-2xl leading-none">
            ×
          </button>
        </div>

        <div className="mb-4 p-3 bg-slate-50 rounded text-sm">
          <div className="font-medium">{invoice.invoice_number}</div>
            <div className="text-slate-600">{invoice.organization_name}</div>
            <div className="mt-2 flex justify-between">
              <span>Saldo pendiente:</span>
              <span className="font-bold text-orange-600">
                {money(effectiveBalance)}
              </span>
            </div>
          {receiptPoint && (
            <div className="mt-2 text-slate-600">
              Punto de expedición (recibo): <strong>{receiptPoint}</strong>
            </div>
          )}
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium mb-1">Fecha de emisión</label>
            <input
              type="date"
              className="w-full border rounded-lg px-3 py-2"
              value={form.issue_date}
              onChange={(e) => setForm({ ...form, issue_date: e.target.value })}
              required
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Moneda</label>
            <select
              className="w-full border rounded-lg px-3 py-2"
              value={form.currency}
              onChange={(e) => setForm({ ...form, currency: e.target.value })}
            >
              <option value="USD">USD</option>
              <option value="PYG">GS</option>
              <option value="EUR">EUR</option>
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Monto neto</label>
            <input
              type="number"
              step="0.01"
              className="w-full border rounded-lg px-3 py-2"
              value={form.amount}
              onChange={(e) => setForm({ ...form, amount: e.target.value })}
              placeholder="0.00"
              required
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Método de pago</label>
            <select
              className="w-full border rounded-lg px-3 py-2"
              value={form.payment_method}
              onChange={(e) => setForm({ ...form, payment_method: e.target.value })}
              required
            >
              <option value="transferencia">Transferencia</option>
              <option value="efectivo">Efectivo</option>
              <option value="cheque">Cheque</option>
              <option value="tarjeta">Tarjeta</option>
              <option value="otro">Otro</option>
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Banco / cuenta destino</label>
            <select
              className="w-full border rounded-lg px-3 py-2"
              value={form.bank_account}
              onChange={(e) => setForm({ ...form, bank_account: e.target.value })}
            >
              <option value="gs">ITAU</option>
              <option value="usd">CONTINENTAL</option>
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Referencia</label>
            <input
              type="text"
              className="w-full border rounded-lg px-3 py-2"
              value={form.reference_number}
              onChange={(e) => setForm({ ...form, reference_number: e.target.value })}
              placeholder="Ej: Transferencia #12345"
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Retención IVA</label>
            <select
              className="w-full border rounded-lg px-3 py-2"
              value={form.retention_pct}
              onChange={(e) => setForm({ ...form, retention_pct: e.target.value })}
            >
              <option value="0">Sin retención</option>
              <option value="30">30%</option>
              <option value="70">70%</option>
              <option value="100">100%</option>
            </select>
            <div className="text-xs text-slate-600 mt-1 space-y-0.5">
              <div>Retención: {money(retentionAmount)}</div>
              <div>Monto neto recibo (neto): {money(netAmount)}</div>
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Notas</label>
            <textarea
              className="w-full border rounded-lg px-3 py-2"
              rows="2"
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              placeholder="Notas adicionales..."
            />
          </div>
          <div className="flex gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 px-4 py-2 border rounded-lg hover:bg-slate-50"
              disabled={saving}
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="flex-1 px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700"
              disabled={saving}
            >
              {saving ? 'Guardando...' : 'Registrar pago'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function CreditNoteModal({ invoice, availableCredit, fullOnly = false, onClose, onSuccess }) {
  const money = (v) => fmtMoney(v, invoice?.currency_code || 'USD');
  const [form, setForm] = useState({
    reason: '',
    mode: 'percentage',
    percentage: 100,
    amount: '',
  });
  const [saving, setSaving] = useState(false);

  const items = Array.isArray(invoice.items) ? invoice.items : [];
  const baseTotal = items.reduce(
    (acc, it) => acc + Number(it.quantity || 1) * Number(it.unit_price || 0),
    0
  );
  const pctFactor = fullOnly ? 1 : Math.max(0, Math.min(100, Number(form.percentage) || 0)) / 100;
  let factor = pctFactor;
  if (!fullOnly && form.mode === 'amount') {
    const desired = Number(form.amount) || 0;
    if (baseTotal > 0 && desired > 0) {
      factor = Math.max(0, Math.min(1, desired / baseTotal));
    }
  }
  const creditItems = items.map((it, idx) => {
    const qty = Number(it.quantity || 1);
    const unit = Number(it.unit_price || 0) * factor;
    const subtotal = qty * unit;
    return {
      description: it.description || 'Item',
      quantity: qty,
      unit_price: Number(unit.toFixed(2)),
      subtotal: Number(subtotal.toFixed(2)),
      tax_rate: it.tax_rate ?? 10,
      item_order: it.item_order ?? idx,
    };
  });
  const creditTotal = fullOnly ? Number(availableCredit) : creditItems.reduce((sum, item) => sum + item.subtotal, 0);

  async function handleSubmit(e) {
    e.preventDefault();
    if (!invoice) return;
    if (creditTotal <= 0) {
      alert('El Monto neto debe ser mayor a cero');
      return;
    }
    setSaving(true);
    try {
      await api.post('/invoices/credit-notes', {
        invoice_id: invoice.id,
        reason: form.reason,
        items: fullOnly ? undefined : creditItems,
      });
      alert('Nota de crédito creada');
      onSuccess();
    } catch (err) {
      console.error('Error creating credit note', err);
      alert(err.response?.data?.error || 'No se pudo crear la nota de crédito');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-black/30 flex items-center justify-center p-4 md:p-6 z-50">
      <div className="bg-white rounded-lg p-6 w-full max-w-lg shadow-xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-bold">Nueva nota de crédito</h3>
          <button onClick={onClose} className="text-2xl leading-none">×</button>
        </div>

        <div className="mb-4 p-3 bg-slate-50 rounded text-sm">
          <div className="font-medium">{invoice.invoice_number}</div>
          <div className="text-slate-600">{invoice.organization_name}</div>
          <div className="mt-2 flex justify-between">
            <span>Disponible para acreditar:</span>
            <span className="font-bold text-amber-700">{money(availableCredit)}</span>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium mb-1">Motivo</label>
            <input
              type="text"
              className="w-full border rounded-lg px-3 py-2"
              value={form.reason}
              onChange={(e) => setForm({ ...form, reason: e.target.value })}
              placeholder="Ej: devolución parcial"
            />
          </div>

          {!fullOnly && <div>
            <label className="block text-sm font-medium mb-1">Porcentaje a acreditar</label>
            <input
              type="number"
              min="1"
              max="100"
              className="w-full border rounded-lg px-3 py-2"
              value={form.percentage}
              onChange={(e) => setForm({ ...form, percentage: e.target.value })}
              disabled={form.mode !== 'percentage'}
            />
            <p className="text-xs text-slate-500 mt-1">
              Se prorratea sobre los ítems de la factura. Valor estimado: {money(creditTotal)}.
            </p>
          </div>}

          {!fullOnly && <div>
            <label className="block text-sm font-medium mb-1">Tipo de cálculo</label>
            <select
              className="w-full border rounded-lg px-3 py-2 mb-2"
              value={form.mode}
              onChange={(e) => setForm({ ...form, mode: e.target.value })}
            >
              <option value="percentage">Porcentaje</option>
              <option value="amount">Monto neto</option>
            </select>
            <label className="block text-sm font-medium mb-1">Monto neto a acreditar</label>
            <input
              type="number"
              min="0"
              step="0.01"
              className="w-full border rounded-lg px-3 py-2"
              value={form.amount}
              onChange={(e) => setForm({ ...form, amount: e.target.value })}
              disabled={form.mode !== 'amount'}
              placeholder="Ej: 500.00"
            />
          </div>}
          {fullOnly && <p className="text-sm text-amber-800">Se acreditará el importe completo de la factura original.</p>}

          <div className="flex gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 px-4 py-2 border rounded-lg hover:bg-slate-50"
              disabled={saving}
            >
              Cancelar
            </button>
            <button
              type="submit"
      className="flex-1 px-4 py-2 bg-amber-600 text-white rounded-lg hover:bg-amber-700"
      disabled={saving}
    >
      {saving ? 'Guardando...' : 'Crear nota de crédito'}
    </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function CreditNoteViewModal({ creditNoteId, onClose, onRefresh }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [issuing, setIssuing] = useState(false);
  const [canceling, setCanceling] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [fiscalState, setFiscalState] = useState(null);
  const [fiscalVersion, setFiscalVersion] = useState(0);
  const [mockScenario, setMockScenario] = useState('approved');
  const money = (v) => fmtMoney(v, data?.invoice?.currency_code || 'USD');

  useEffect(() => {
    loadDetail();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [creditNoteId]);

  async function loadDetail() {
    setLoading(true);
    try {
      const { data } = await api.get(`/invoices/credit-notes/${creditNoteId}`);
      setData(data);
    } catch (e) {
      console.error('Error loading credit note', e);
      alert(e.response?.data?.error || 'No se pudo cargar la nota de crédito');
      onClose();
    } finally {
      setLoading(false);
    }
  }

  async function handleIssue() {
    if (!data) return;
    setIssuing(true);
    try {
      if (data.fiscal_mode === 'electronic') {
        const validation = await api.get(`/invoices/credit-notes/${creditNoteId}/fiscal-validation`);
        if (!validation.data.valid) return alert((validation.data.errors || []).join('\n'));
      }
      if (!confirm(data.fiscal_mode === 'electronic' && fiscalState?.environment === 'production'
        ? '¿Enviar esta nota de crédito REAL a FactPy Producción? Esta acción reserva un número fiscal.'
        : `¿Emitir la nota de crédito ${data.credit_note_number}?`)) return;
      await api.post(`/invoices/credit-notes/${creditNoteId}/issue`, data.fiscal_mode === 'electronic' ? { mock_scenario: mockScenario } : {});
      if (data.fiscal_mode === 'electronic') setFiscalVersion((value) => value + 1);
      await loadDetail();
      onRefresh?.();
      alert(data.fiscal_mode === 'electronic' ? 'Envío iniciado. Consultá el estado fiscal.' : 'Nota de crédito emitida');
    } catch (e) {
      console.error('Error issuing credit note', e);
      alert(e.response?.data?.error || 'No se pudo emitir la nota de crédito');
    } finally {
      setIssuing(false);
    }
  }

  async function handleCancel() {
    if (!data) return;
    const reason = data.fiscal_mode === 'electronic' ? prompt('Motivo de cancelación fiscal:') : '';
    if (data.fiscal_mode === 'electronic' && !reason) return;
    if (!confirm(`¿Anular la nota de crédito ${data.credit_note_number}?`)) return;
    setCanceling(true);
    try {
      const { data: cancelResult } = await api.post(`/invoices/credit-notes/${creditNoteId}/cancel`, { reason });
      if (data.fiscal_mode === 'electronic') setFiscalVersion((value) => value + 1);
      await loadDetail();
      onRefresh?.();
      alert(data.fiscal_mode !== 'electronic' ? 'Nota de crédito anulada' : cancelResult.status === 'approved'
        ? 'Nota de crédito cancelada por FactPy y actualizada en el CRM.'
        : cancelResult.status === 'rejected' ? `FactPy rechazó la cancelación: ${cancelResult.message || 'Sin motivo informado'}`
        : `No se confirmó el resultado de FactPy: ${cancelResult.message || 'resultado incierto'}. Revisá el evento antes de volver a intentar.`);
    } catch (e) {
      console.error('Error canceling credit note', e);
      alert(e.response?.data?.error || 'No se pudo anular la nota de crédito');
    } finally {
      setCanceling(false);
    }
  }

  async function handleDownload() {
    if (!data) return;
    setDownloading(true);
    try {
      const res = await api.get(`/invoices/credit-notes/${creditNoteId}/pdf`, { responseType: 'blob' });
      const blob = new Blob([res.data], { type: 'application/pdf' });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `nc-${data.credit_note_number || creditNoteId}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (e) {
      console.error('Error descargando PDF de nota de crédito', e);
      alert(e.response?.data?.error || 'No se pudo descargar el PDF');
    } finally {
      setDownloading(false);
    }
  }

  if (loading) {
    return (
      <div className="fixed inset-0 bg-black/30 flex items-center justify-center p-4 md:p-6 z-50">
        <div className="bg-white rounded-lg p-6 w-full max-w-lg shadow-xl max-h-[90vh] overflow-y-auto">
          <div>Cargando nota de crédito...</div>
        </div>
      </div>
    );
  }

  if (!data) return null;

  return (
    <div className="fixed inset-0 bg-black/30 flex items-center justify-center p-4 md:p-6 z-50">
      <div className="bg-white rounded-lg p-6 w-full max-w-2xl shadow-xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-4">
          <div>
            <div className="text-sm text-slate-500">Nota de credito</div>
            <div className="text-xl font-bold">{data.credit_note_number}</div>
            <div className="text-sm text-slate-500">
              Estado: {data.status} · {fmtDate(data.issue_date)}
            </div>
          </div>
          <div className="flex items-center gap-2">
            {data.status === 'borrador' && (data.fiscal_mode !== 'electronic' || fiscalState?.status === 'draft') && (
              <>
              {data.fiscal_mode === 'electronic' && fiscalState?.environment === 'mock' &&
                <select aria-label="Escenario de prueba" className="px-2 py-1 border rounded text-sm" value={mockScenario}
                  onChange={(event) => setMockScenario(event.target.value)}>
                  <option value="approved">Aprobación</option>
                  <option value="rejected">Rechazo</option>
                  <option value="delayed">Demora</option>
                  <option value="uncertain">Respuesta incierta</option>
                  <option value="network_error">Error de red</option>
                </select>}
              <button
                onClick={handleIssue}
                className="px-3 py-1 rounded bg-amber-600 text-white text-sm hover:bg-amber-700 disabled:opacity-50"
                disabled={issuing}
              >
                {issuing ? 'Enviando…' : data.fiscal_mode === 'electronic' ? 'Enviar a FactPy' : 'Emitir'}
              </button>
              </>
            )}
            {data.status !== 'anulada' && (data.fiscal_mode !== 'electronic' || data.status === 'emitida') && (
              <button
                onClick={handleCancel}
                className="px-3 py-1 rounded border border-slate-300 text-sm hover:bg-slate-50 disabled:opacity-50"
                disabled={canceling || Boolean(fiscalState?.cancellation)}
              >
                {canceling ? 'Anulando…' : 'Anular'}
              </button>
            )}
            {data.fiscal_mode !== 'electronic' && <button
              onClick={handleDownload}
              className="px-3 py-1 rounded bg-orange-600 text-white text-sm hover:bg-orange-700 disabled:opacity-50"
              disabled={downloading}
            >
              {downloading ? 'Descargando…' : 'PDF'}
            </button>}
            <button onClick={onClose} className="text-2xl leading-none">×</button>
          </div>
        </div>

        {data.fiscal_mode === 'electronic' &&
          <div className="mb-4"><FiscalStatusPanel key={fiscalVersion} type="credit_note" id={creditNoteId} onState={setFiscalState} onRefresh={() => { loadDetail(); onRefresh?.(); }} /></div>}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
          <div className="bg-slate-50 rounded p-3 text-sm">
            <div className="font-semibold">Factura</div>
            <div>{data.invoice?.invoice_number}</div>
            <div className="text-slate-600">{data.invoice?.organization_name}</div>
          </div>
          <div className="bg-slate-50 rounded p-3 text-sm space-y-1">
            <div className="flex justify-between">
              <span>Subtotal</span>
              <span className="font-medium">{money(data.subtotal)}</span>
            </div>
            <div className="flex justify-between">
              <span>Impuesto</span>
              <span className="font-medium">{money(data.tax_amount)}</span>
            </div>
            <div className="flex justify-between font-semibold text-slate-800">
              <span>Total</span>
              <span>{money(data.total_amount)}</span>
            </div>
            <div className="flex justify-between">
              <span>Motivo</span>
              <span className="text-slate-700">{data.reason || 'N/D'}</span>
            </div>
          </div>
        </div>

        <div className="bg-white border rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b font-semibold">Ítems</div>
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left">
              <tr>
                <th className="px-4 py-2">Descripción</th>
                <th className="px-4 py-2 w-20">Cant.</th>
                <th className="px-4 py-2 w-32">Precio</th>
                <th className="px-4 py-2 w-32">Subtotal</th>
              </tr>
            </thead>
            <tbody>
              {(data.items || []).map((it) => (
                <tr key={it.id} className="border-t">
                  <td className="px-4 py-2">{it.description || 'N/D'}</td>
                  <td className="px-4 py-2">{it.quantity}</td>
                  <td className="px-4 py-2">{money(it.unit_price)}</td>
                  <td className="px-4 py-2 font-medium">{money(it.subtotal)}</td>
                </tr>
              ))}
              {(!data.items || data.items.length === 0) && (
                <tr>
                  <td className="px-4 py-3 text-center text-slate-500" colSpan={4}>
                    Sin ítems
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
