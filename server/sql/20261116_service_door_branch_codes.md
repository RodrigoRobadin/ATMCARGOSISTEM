# Codigos ATM por sucursal

Aplicar en `crmdb` como root **antes** de publicar el backend nuevo. Hacer y
verificar un respaldo completo previamente. No modificar `client_doors.ref_int`
ni `service_door_sequences`: son codigos ya asignados.

```sql
CREATE TABLE IF NOT EXISTS service_door_branch_sequences (
  branch_id INT NOT NULL PRIMARY KEY,
  prefix VARCHAR(4) NOT NULL UNIQUE,
  next_number INT UNSIGNED NOT NULL DEFAULT 1,
  FOREIGN KEY (branch_id) REFERENCES org_branches(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
```

Una organizacion con una sola sucursal usa esa sucursal automaticamente.
Con varias, la seleccion es obligatoria al cargar un equipo. El prefijo se
calcula con el nombre comercial y la ubicacion de la sucursal; una vez usado,
queda fijo para sus equipos futuros aunque se cambie el nombre visible.
La numeracion empieza en 001 para un prefijo nuevo; si ya hay codigos propios
con el mismo prefijo, continua despues del mayor para evitar duplicados.
Los codigos previos permanecen intactos.
