// Los datos reales del portafolio, en un solo lugar, para las versiones que los necesiten desde el código
// (rótulos de la escena, capas del stack, colores). El texto que se lee va escrito en el HTML de cada versión.
//
// Reglas del contenido: los stacks van por capa y con tecnologías verificadas; no se nombra Mercado Pago,
// no se promete «sin comisión por venta» y no hay enlaces a código fuente.

export const PERSONA = {
    nombre: 'Alexander Ibarra',
    titulo: 'Analista de Sistemas',
    lugar: 'Puerto Iguazú, Misiones',
    pais: 'Argentina',
    rol: 'Robótica, apps y plataformas web.',
    presentacion: 'Enseño robótica y desarrollo productos digitales. Soy cofundador de Órbita y fundador de Hefesto 3D.',
    email: 'alexanderibarra.dev@gmail.com',
    linkedin: 'https://www.linkedin.com/in/alexander-ibarra-179238170/',
    github: 'https://github.com/ale050417',
    cv: '/assets/Alexander_Ibarra_CV.pdf',
    foto: '/assets/alexander-ibarra-480.webp',
    datos: [
        ['4', 'productos publicados'],
        ['3', 'apps en Google Play'],
        ['2', 'también en el App Store'],
        ['CPO', 'y cofundador de Órbita'],
    ],
};

export const PROYECTOS = [
    {
        id: 'orbita',
        nombre: 'Órbita',
        tipo: 'SaaS de e-commerce',
        estado: 'En producción',
        color: '#6ea4ff',
        lema: 'Una tienda online propia para cada comercio.',
        descripcion: 'Catálogo, stock, ventas y clientes en un solo panel. La fundé con dos compañeros de facultad y dirijo el producto.',
        destacados: [['Demo', 'abierta para probar'], ['1', 'panel para todo'], ['IA', 'asistente Orbi']],
        rol: 'Cofundador y CPO',
        con: [
            { nombre: 'Mateo Rojas', cargo: 'CEO', enlace: 'https://www.orbita.site/nosotros' },
            { nombre: 'Alan Vega', cargo: 'CTO', enlace: 'https://www.orbita.site/nosotros' },
        ],
        capas: [
            ['Frontend', ['Next.js 16', 'React 19', 'TypeScript', 'Tailwind CSS', 'TanStack Query']],
            ['Backend', ['NestJS 11', 'Prisma', 'PostgreSQL', 'JWT + Argon2']],
            ['IA', ['Gemini', 'Groq', 'ONNX Runtime']],
            ['Infra', ['Google Cloud Run', 'Vercel', 'Cloudflare R2', 'GitHub Actions']],
        ],
        enlaces: [
            { texto: 'Visitar orbita.site', url: 'https://www.orbita.site/' },
            { texto: 'Probar la demo', url: 'https://demo.orbita.site/' },
        ],
        logo: '/assets/projects/orbita-logo.webp',
        capturas: ['/assets/projects/orbita-home.webp', '/assets/projects/orbita-panel-800.webp'],
    },
    {
        id: 'fadely',
        nombre: 'Fadely',
        tipo: 'App Android y iOS',
        estado: 'En desarrollo activo',
        color: '#ff7a6b',
        lema: 'La gestión de turnos para barberías, en una sola app.',
        descripcion: 'Digitaliza el trabajo diario de una barbería: el cliente reserva en segundos y el dueño organiza agenda, servicios y equipo desde un solo lugar. Fue mi proyecto final de la carrera y está publicada en Google Play y en el App Store.',
        puntos: [
            'Alta de la barbería en cuatro pasos guiados',
            'Equipo con códigos de vinculación y permisos',
            'Reservas con varios servicios y cola virtual',
        ],
        rol: 'Producto, diseño y desarrollo',
        capas: [
            ['App', ['Flutter', 'Dart', 'Riverpod', 'GoRouter']],
            ['Backend', ['Supabase', 'PostgreSQL', 'Row Level Security', 'Edge Functions']],
            ['Servicios', ['Hive · datos locales', 'Firebase Cloud Messaging', 'OpenStreetMap']],
        ],
        enlaces: [
            { texto: 'Google Play', url: 'https://play.google.com/store/apps/details?id=com.ibarra.fadely', marca: 'googleplay' },
            { texto: 'App Store', url: 'https://apps.apple.com/app/id6829031654', marca: 'apple' },
        ],
        logo: '/assets/projects/fadely-logo.webp',
        capturas: ['/assets/projects/fadely-pantalla.webp'],
    },
    {
        id: 'hefesto',
        nombre: 'Hefesto 3D',
        tipo: 'Vidriera digital · web y app',
        estado: 'En producción',
        color: '#e6b04a',
        lema: 'Impresión 3D a pedido: el catálogo de mi emprendimiento.',
        descripcion: 'Más de cien productos con filtros por categoría, pedidos a medida y un panel de gestión propio. Puede funcionar como tienda con checkout; hoy la uso como vidriera digital, y cada consulta sale directo a WhatsApp.',
        puntos: [
            'Catálogo, ofertas y pedidos a medida',
            'Panel de gestión para productos y pedidos',
            'App para Android y iPhone, con el catálogo y el panel del equipo',
        ],
        rol: 'Fundador · diseño y desarrollo full-stack',
        capas: [
            ['Frontend', ['Next.js 16 · App Router', 'React 19', 'TypeScript', 'Tailwind CSS 4']],
            ['App', ['Flutter', 'Dart', 'API compartida con la web']],
            ['Datos', ['PostgreSQL', 'Drizzle ORM', 'Supabase Auth', 'Zod']],
            ['Calidad', ['Vitest', 'Playwright', 'GitHub Actions']],
            ['Infra', ['Vercel', 'Resend']],
        ],
        enlaces: [
            { texto: 'Visitar hefesto3d.com.ar', url: 'https://hefesto3d.com.ar/' },
            { texto: 'Google Play', url: 'https://play.google.com/store/apps/details?id=ar.com.hefesto3d.hefesto', marca: 'googleplay' },
            { texto: 'App Store', url: 'https://apps.apple.com/ar/app/id6834978841', marca: 'apple' },
        ],
        logo: '/assets/projects/hefesto-logo.webp',
        capturas: ['/assets/projects/hefesto-catalogo.webp'],
    },
    {
        id: 'arduino',
        nombre: 'Arduino IOT',
        tipo: 'App Android · IoT',
        estado: 'Publicada · v2.0',
        color: '#ff9a3d',
        lema: 'Los sensores de tu Arduino en el teléfono, por Bluetooth y con alarmas al instante.',
        descripcion: 'Se conecta a módulos HC-05 y HC-06 y muestra en vivo temperatura, humedad, calidad del aire, llama y sonido. Las alarmas de fuego, gas y temperatura corren en el Arduino: suenan aunque el teléfono no esté conectado y pueden llamar solas a un número de emergencia. Desde la app también se manejan el LED, el relé, el buzzer y una pantalla LCD, y se elige el pin de cada módulo sin tocar el código. Trae un modo demo para probarla sin hardware.',
        rol: 'Diseño, app y firmware',
        capas: [
            ['App', ['Flutter', 'Dart', 'Bluetooth SPP', 'Tests del protocolo']],
            ['Firmware', ['Arduino · C++', 'Protocolo serie propio', 'EEPROM']],
            ['Hardware', ['HC-05 / HC-06', 'DHT11', 'MQ135', 'LCD I²C']],
        ],
        enlaces: [
            { texto: 'Ver en Google Play', url: 'https://play.google.com/store/apps/details?id=com.alexander.appiot', marca: 'googleplay' },
        ],
        logo: '/assets/projects/arduino-iot-logo.webp',
        capturas: ['/assets/projects/arduino-iot.webp'],
    },
];

export const SOBRE_MI = {
    titulo: 'La robótica es lo mío.',
    parrafos: [
        'Desde 2021 doy clases de robótica y programación en la Escuela de Robótica: Arduino, ESP32, sensores, impresión 3D y equipos de estudiantes que llevan sus proyectos a ferias y competencias de la Red Maker.',
        'Con esa misma lógica de armar, probar y terminar construyo software: apps en Flutter y plataformas web que negocios reales usan. También soy fundador de Hefesto 3D, mi emprendimiento de impresión 3D a pedido.',
    ],
    // (se recibió de Analista de Sistemas el viernes 18 de diciembre de 2026)
    trayectoria: [
        ['Hoy', 'Cofundador y CPO', 'Órbita'],
        ['Hoy', 'Fundador', 'Hefesto 3D'],
        ['2021 — hoy', 'Facilitador técnico', 'Escuela de Robótica'],
        ['2026', 'Analista de Sistemas', 'IAES'],
    ],
    habilidades: [
        ['Robótica', ['Arduino', 'ESP32', 'Sensores', 'Impresión 3D']],
        ['Software', ['Flutter', 'Dart', 'Next.js', 'React', 'TypeScript', 'Supabase', 'PostgreSQL', 'Firebase']],
    ],
};

export const CONTACTO = {
    titulo: '¿Armamos algo?',
    texto: 'Escribime por el medio que prefieras. Respondo en 24 a 48 horas.',
};
