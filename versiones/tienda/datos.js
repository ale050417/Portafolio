// Datos reales: contribuciones públicas de github.com/ale050417 en 2026 (tomadas el 30/12/2026), recorrido y tecnologías del CV.
export const DIAS = [0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,3,0,0,1,13,15,21,0,0,0,0,0,6,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1,0,1,4,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,22,7,0,3,13,26,0,0,0,0,0,0,0,13,27,0,0,0,1,10,6,0,5,20,15,10,24,21,0,0,0,0,0,0,8,11,19,6,6,0,0,0,10,1,0,3,4,0,14,10,1,0,0,3,10,2,9,2,0,0,0,0,0,22,16,0,5,0,0,7,0,0,4,0,4,11,9,6,3,24,1,0,1,6,18,12,67,0,4,0,0,27,27,9,0,0,0,7,5,0,0,0,0,0,0,0,0,2,14,7,0,0,4,0,1,0,0,0,0,0,1,0,0,0,0,0,1,10,0,0,0,0,16,13,0,0,1,0,0,0,14,6,0,0,0,0,0,0,0,0,0,14,2,8,12,3,0,1,0,0,0,8,8,0,0,0,1,1,0,0,0,0,4,8,0,0,0,0,3,0,7,8,0,0,0,2,0,0,1,3,10,9,5,4,0,20,6,5];
export const TOTAL = 945, ACTIVOS = 103, MAXIMO = 67;
export const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const D0 = new Date(2026, 0, 1);
export const fecha = i => { const f = new Date(2026, 0, 1 + i); return { d: f.getDate(), m: f.getMonth(), s: (f.getDay() + 6) % 7, sem: Math.floor((i + (D0.getDay() + 6) % 7) / 7) }; }; // s: 0 es lunes
export const cuenta = i => { const f = fecha(i), n = DIAS[i] || 0; return `${f.d} de ${MESES[f.m]}: ${n ? n + (n > 1 ? ' contribuciones' : ' contribución') : 'sin contribuciones'}`; };
export const SEMANAS = Array.from({ length: 53 }, () => 0); DIAS.forEach((n, i) => SEMANAS[fecha(i).sem] += n);
export const PORMES = Array.from({ length: 12 }, () => 0); DIAS.forEach((n, i) => PORMES[fecha(i).m] += n);
export const HIS = [
  { a: '2014', f: '2014 a 2019', i: 2014, z: 2019, r: 'Técnico en Informática', e: 'EPET N.º 4 O.E.A.', d: '' },
  { a: '2019', f: '2019', i: 2019, z: 2019, r: 'Pasante de servicio técnico', e: 'Cable Video Imagen Canal SRL', d: '' },
  { a: '2021', f: '2021 a hoy', i: 2021, z: 0, r: 'Facilitador técnico', e: 'Escuela de Robótica', d: 'Doy clases de robótica y programación en primaria y secundaria, y acompaño a equipos en ferias y competencias.' },
  { a: '2022', f: '2022 a hoy', i: 2022, z: 0, r: 'Fundador', e: 'Hefesto 3D', d: 'Imprimo productos personalizados a pedido. Desarrollé la web y la app con las que vende y se gestiona.' },
  { a: '2026', f: '2026 a hoy', i: 2026, z: 0, r: 'Cofundador y CPO', e: 'Órbita', d: 'Dirijo el producto junto a dos cofundadores: qué se construye, en qué orden y cómo se usa.' },
  { a: '2026', f: '2026', i: 2026, z: 2026, r: 'Analista de Sistemas', e: 'IAES', d: '' }
];
export const TEC = [
  ['Mobile', ['Flutter', 'Dart', 'Riverpod', 'GoRouter', 'Google Play', 'App Store']],
  ['Web', ['TypeScript', 'React', 'Next.js', 'Node.js', 'HTML', 'CSS', 'Tailwind CSS']],
  ['Datos', ['PostgreSQL', 'SQL', 'APIs REST', 'Supabase', 'Firebase', 'Drizzle ORM']],
  ['Calidad', ['Git', 'GitHub Actions', 'Vitest', 'Playwright', 'Vercel']],
  ['Robótica', ['Arduino', 'ESP32', 'C++', 'Bluetooth', 'Sensores', 'Impresión 3D']]
];
export const PROY = [
  ['Órbita', ['Next.js', 'React', 'NestJS', 'PostgreSQL', 'Google Cloud']],
  ['Fadely', ['Flutter', 'Riverpod', 'Supabase', 'PostgreSQL', 'Firebase']],
  ['Albot', ['TypeScript', 'Three.js', 'Blockly', 'Electron', 'Capacitor']],
  ['Arduino IOT', ['Flutter', 'C++', 'Arduino', 'Bluetooth']],
  ['Hefesto 3D', ['Next.js', 'TypeScript', 'Flutter', 'Drizzle ORM', 'Playwright']]
];
export const usan = t => PROY.filter(p => p[1].includes(t)).map(p => p[0]);
