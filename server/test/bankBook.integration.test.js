import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

test('local bank book includes administrative payments without double-counting unified orders',
  { skip: process.env.ATM_BANK_BOOK_DB_TEST !== '1' }, async () => {
    const [{ default: pool }, { buildBankBook, loadBankBookRows }] = await Promise.all([
      import('../src/services/db.js'), import('../src/services/bankBook.js'),
    ]);
    const conn = await pool.getConnection();
    const account = { id: 999999, alias: `TEST-BANK-${Date.now()}`, account_number: '', currency_code: 'PYG' };
    try {
      await conn.beginTransaction();
      const [expense] = await conn.query(`INSERT INTO admin_expenses
        (expense_date, amount, currency_code, status, receipt_number)
        VALUES ('2026-11-19', 200, 'PYG', 'pagado', 'TEST-ADMIN')`);
      const [adminPayment] = await conn.query(`INSERT INTO admin_expense_payments
        (expense_id, payment_date, method, account, amount, currency_code, status)
        VALUES (?, '2026-11-19', 'Transferencia', ?, 200, 'PYG', 'confirmado')`,
      [expense.insertId, account.alias]);
      const [invoice] = await conn.query(`INSERT INTO operation_expense_invoices
        (operation_id, currency_code, receipt_number) VALUES (1, 'PYG', 'TEST-OPS')`);
      const [operationPayment] = await conn.query(`INSERT INTO operation_expense_payments
        (invoice_id, payment_date, method, account, amount, status)
        VALUES (?, '2026-11-19', 'Transferencia', ?, 100, 'confirmado')`,
      [invoice.insertId, account.alias]);

      const direct = await loadBankBookRows(conn, account, '2026-11-01');
      assert.deepEqual(new Set(direct.map((row) => row.source_type)),
        new Set(['admin_expense', 'operation_expense']));
      assert.equal(buildBankBook(0, direct).debits, '300.00');

      const requestId = randomUUID();
      const orderNumber = `TEST-${Date.now().toString(36)}`;
      const [order] = await conn.query(`INSERT INTO ap_payment_orders
        (request_id, order_number, supplier_id, supplier_name, currency_code, amount)
        VALUES (?, ?, 1, 'TEST', 'PYG', 200)`, [requestId, orderNumber]);
      const [item] = await conn.query(`INSERT INTO ap_payment_order_items
        (order_id, source_type, source_id, amount) VALUES (?, 'admin-expense', ?, 200)`,
      [order.insertId, expense.insertId]);
      const [orderPayment] = await conn.query(`INSERT INTO ap_payment_order_payments
        (order_id, request_id, payment_date, method, company_account, receipt_path, receipt_name, amount)
        VALUES (?, ?, '2026-11-19', 'Transferencia', ?, 'TEST', 'TEST', 200)`,
      [order.insertId, requestId, account.alias]);
      await conn.query(`INSERT INTO ap_payment_order_allocations
        (payment_id, item_id, amount, source_payment_id) VALUES (?, ?, 200, ?)`,
      [orderPayment.insertId, item.insertId, adminPayment.insertId]);

      const linked = await loadBankBookRows(conn, account, '2026-11-01');
      assert.equal(linked.some((row) => row.source_type === 'admin_expense' &&
        Number(row.source_id) === adminPayment.insertId), false);
      assert.equal(linked.some((row) => row.source_type === 'operation_expense' &&
        Number(row.source_id) === operationPayment.insertId), true);
      const orderRow = linked.find((row) => row.source_type === 'payment_order' &&
        Number(row.source_id) === orderPayment.insertId);
      assert.match(orderRow.description, /gasto administrativo/);
      assert.equal(buildBankBook(0, linked).debits, '300.00');
    } finally {
      await conn.rollback();
      conn.release();
      await pool.end();
    }
  });
