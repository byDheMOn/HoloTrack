
# HoloTracker

Aplicación web personal para registrar, consultar y gestionar pedidos de tiendas online.

## Características

- Autenticación mediante Supabase.
- Gestión personal de pedidos.
- Almacenamiento en base de datos PostgreSQL.
- Protección de datos mediante Row Level Security (RLS).
- Interfaz web adaptable a distintos dispositivos.

## Tecnologías

- HTML
- CSS
- JavaScript
- Supabase
- GitHub Pages

## Estructura del proyecto

```text
holotracker/
├── app/
│   ├── config.js
│   ├── index.html
│   ├── css/
│   │   └── styles.css
│   └── js/
│       └── app.js
├── .gitignore
├── package.json
├── CHANGELOG.md
└── README.md
```

## Configuración

La conexión con Supabase se configura en `app/config.js`.

Se utilizan la URL del proyecto y la clave Publishable de Supabase.

Nunca se deben incluir claves Secret o service_role en el frontend.

## Desarrollo local

La aplicación utiliza JavaScript nativo y módulos ES.

Para ejecutarla localmente, utiliza un servidor web estático, como Live Server en Visual Studio Code.

Abre `app/index.html` mediante Live Server.

## Versionado

El proyecto sigue Semantic Versioning:

`MAJOR.MINOR.PATCH`

## Estado del proyecto

Versión actual: **0.0.1**

Proyecto en desarrollo.
