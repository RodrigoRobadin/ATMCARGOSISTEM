# Sucursales y estado de cuenta (MariaDB)

Aplicar **antes** de publicar el backend que usa estos campos. En produccion, hacer un
respaldo completo verificado con `mysqldump` como root. No ejecutar un backfill:
las facturas anteriores deben conservar `org_branch_id = NULL`.

Ejecutar en `crmdb`, comprobando antes con `SHOW COLUMNS` / `SHOW INDEX` si alguna
sentencia ya fue aplicada (por ejemplo, por el arranque local del servidor):

```sql
ALTER TABLE org_branches
  ADD COLUMN expedition_point VARCHAR(3) NULL;

ALTER TABLE org_branches
  ADD UNIQUE KEY uq_org_branch_expedition (org_id, expedition_point);

CREATE TABLE org_branch_contacts (
  branch_id INT NOT NULL,
  contact_id INT NOT NULL,
  PRIMARY KEY (branch_id, contact_id),
  FOREIGN KEY (branch_id) REFERENCES org_branches(id) ON DELETE CASCADE,
  FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

ALTER TABLE invoices
  ADD COLUMN org_branch_id INT NULL,
  ADD INDEX idx_invoices_org_branch (organization_id, org_branch_id);
```

El punto de sucursal es un identificador del **cliente** y no cambia el
establecimiento ni el punto fiscal emisor de ATM. `NULL` representa documentos
anteriores o sin sucursal determinada. La unicidad se aplica solo dentro de
cada organizacion; distintos clientes pueden usar el mismo punto.

Verificacion posterior:

```sql
SELECT COUNT(*) AS facturas_historicas_sin_sucursal
FROM invoices WHERE org_branch_id IS NULL;

SHOW INDEX FROM org_branches WHERE Key_name = 'uq_org_branch_expedition';
SHOW COLUMNS FROM invoices LIKE 'org_branch_id';
```
