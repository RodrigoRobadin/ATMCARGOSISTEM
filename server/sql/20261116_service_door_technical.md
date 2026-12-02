# Ficha técnica de equipos

Antes de publicar este cambio, hacer un backup de `crmdb` y ejecutar como root:

```sql
CREATE TABLE IF NOT EXISTS service_door_technical_sheets (
  door_id INT NOT NULL PRIMARY KEY,
  sheet_type VARCHAR(30) NOT NULL,
  data_json LONGTEXT NOT NULL,
  updated_by INT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (door_id) REFERENCES client_doors(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS service_door_attachments (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  door_id INT NOT NULL,
  kind VARCHAR(20) NOT NULL,
  slot TINYINT UNSIGNED NOT NULL,
  original_name VARCHAR(255) NOT NULL,
  stored_name VARCHAR(80) NOT NULL,
  mime_type VARCHAR(40) NOT NULL,
  uploaded_by INT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_door_attachment_slot (door_id, kind, slot),
  INDEX idx_door_attachment_door (door_id),
  FOREIGN KEY (door_id) REFERENCES client_doors(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
```

Los archivos se guardan en `server/private_uploads/service-doors/`. Este directorio debe ser escribible por el proceso del backend y respaldarse junto con la base de datos. No se publica mediante Nginx.
