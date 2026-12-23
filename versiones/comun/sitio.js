// Lo que comparten todas las versiones del portafolio y no depende de cómo se vean:
// el formulario de contacto, copiar el email, la hora de Puerto Iguazú, el año, la actividad de GitHub
// y el enlace de vuelta al selector de versiones.
//
// Cada versión arma su propio HTML y su propio estilo; acá solo se buscan estos ids:
//   formulario   #contactForm (campos name, email, message y el campo trampa website),
//                #formStatus, #contactSubmit (con un .btn__label adentro),
//                #name-error, #email-error, #message-error
//   email        #emailText (el texto del email) y #copyEmail (con un .copy-btn__label adentro)
//   hora         #localTime
//   año          #year
//   GitHub       #activitySummary
// Si alguno no está en la página, esa parte no hace nada.

const validators = {
    name: (value) => (value ? '' : 'Decime tu nombre.'),
    email: (value) => {
        if (!value) return 'Necesito un email para responderte.';
        return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) ? '' : 'Ese email no parece válido. Revisalo.';
    },
    message: (value) => (value ? '' : 'Escribí tu mensaje.'),
};

// de dónde llegó quien escribe (lo guarda el sitio principal al entrar)
function landing() {
    try {
        const saved = sessionStorage.getItem('portafolio:llegada');
        if (saved) return JSON.parse(saved);
    } catch (_) { }
    return { search: location.search, referrer: document.referrer };
}

// ===== Formulario de contacto =====
// Avisa con el evento «sitio:mensaje» (detail: 'enviado' o 'error') por si la versión quiere festejarlo.
export function formulario() {
    const form = document.getElementById('contactForm');
    const formStatus = document.getElementById('formStatus');
    const submitBtn = document.getElementById('contactSubmit');
    if (!form) return;

    const fields = ['name', 'email', 'message'].map((name) => form.elements[name]).filter(Boolean);

    function validateField(field) {
        const validate = validators[field.name];
        if (!validate) return true;

        const message = validate(field.value.trim());
        const error = document.getElementById(`${field.name}-error`);

        field.setAttribute('aria-invalid', String(Boolean(message)));
        if (error) {
            error.textContent = message;
            error.hidden = !message;
        }
        if (message) field.setAttribute('aria-describedby', `${field.name}-error`);
        else field.removeAttribute('aria-describedby');

        return !message;
    }

    function setStatus(kind, message) {
        if (!formStatus) return;
        formStatus.hidden = !message;
        formStatus.dataset.kind = kind;
        formStatus.textContent = message;
    }

    function setSending(sending) {
        if (!submitBtn) return;
        submitBtn.disabled = sending;
        const label = submitBtn.querySelector('.btn__label');
        if (label) label.textContent = sending ? 'Enviando…' : 'Enviar mensaje';
    }

    fields.forEach((field) => {
        field.addEventListener('blur', () => validateField(field));
        field.addEventListener('input', () => {
            if (field.getAttribute('aria-invalid') === 'true') validateField(field);
        });
    });

    form.addEventListener('submit', async (e) => {
        e.preventDefault();

        const invalid = fields.filter((field) => !validateField(field));
        if (invalid.length) {
            setStatus('error', invalid.length === 1 ? 'Revisá el campo marcado.' : `Revisá los ${invalid.length} campos marcados.`);
            invalid[0].focus();
            return;
        }

        setStatus('', '');
        setSending(true);

        const data = {
            name: form.elements.name.value.trim(),
            email: form.elements.email.value.trim(),
            subject: '',
            message: form.elements.message.value.trim(),
            website: form.elements.website ? form.elements.website.value : '',
            ...landing(),
        };

        try {
            const res = await fetch('/api/contact', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(data),
            });

            const raw = await res.text();
            let answer = {};
            try {
                answer = raw ? JSON.parse(raw) : {};
            } catch (_) { }

            if (!res.ok) {
                throw new Error(answer.error || 'No se pudo enviar el mensaje. Probá de nuevo o escribime por mail.');
            }

            form.reset();
            setStatus('success', 'Mensaje enviado. Gracias por escribir: te respondo a la brevedad.');
            window.dispatchEvent(new CustomEvent('sitio:mensaje', { detail: 'enviado' }));
        } catch (err) {
            const offline = err instanceof TypeError;
            setStatus('error', offline ? 'No hay conexión. Probá de nuevo en un momento.' : err.message);
            window.dispatchEvent(new CustomEvent('sitio:mensaje', { detail: 'error' }));
        } finally {
            setSending(false);
            formStatus?.focus();
        }
    });
}

// ===== Copiar el email =====
export function copiarEmail() {
    const button = document.getElementById('copyEmail');
    if (!button) return;

    button.addEventListener('click', async () => {
        const email = document.getElementById('emailText')?.textContent.trim();
        const label = button.querySelector('.copy-btn__label');
        if (!email) return;

        try {
            await navigator.clipboard.writeText(email);
            button.classList.add('is-copied');
            if (label) label.textContent = 'Copiado';
        } catch (_) {
            if (label) label.textContent = 'No se pudo copiar';
        }

        setTimeout(() => {
            button.classList.remove('is-copied');
            if (label) label.textContent = 'Copiar';
        }, 2200);
    });
}

// ===== La hora de Puerto Iguazú =====
export function horaLocal() {
    const target = document.getElementById('localTime');
    if (!target) return;

    try {
        const clock = new Intl.DateTimeFormat('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', hour: '2-digit', minute: '2-digit', hour12: false });
        const hand = document.createElement('span');
        const hint = document.createElement('span');
        hint.className = 'sr-only';
        hint.textContent = 'Hora local: ';
        target.append(hint, hand);
        const tell = () => { hand.textContent = `${clock.format(new Date())} hs`; };
        tell();
        target.hidden = false;
        setInterval(tell, 15000);
    } catch (_) {
        // sin datos de husos horarios en el navegador, queda solo el lugar
    }
}

// ===== Año del pie =====
export function anio() {
    const year = document.getElementById('year');
    if (year) year.textContent = new Date().getFullYear();
}

// ===== Actividad en GitHub =====
// Devuelve { total, counts: { 'AAAA-MM-DD': n }, rangeStart, rangeEnd } o null si no hay datos
// (/api/github solo existe en Vercel: en local siempre da null).
export async function actividadGitHub() {
    const summary = document.getElementById('activitySummary');

    try {
        const res = await fetch('/api/github', { cache: 'no-store' });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Error cargando contribuciones');

        // la API repite cada fecha una vez por contribución (con tope)
        const counts = {};
        (data.activityData || '').split(',').filter(Boolean).forEach((date) => {
            counts[date] = (counts[date] || 0) + 1;
        });

        const total = Number(data.total || 0);
        if (summary) summary.textContent = `${total.toLocaleString('es-AR')} contribuciones en ${data.rangeStart.slice(0, 4)}`;
        return { total, counts, rangeStart: data.rangeStart, rangeEnd: data.rangeEnd };
    } catch (_) {
        return null;
    }
}

// ===== Vuelta al selector de versiones =====
// (solo mientras las versiones viven en /versiones/; cada una puede reubicarlo con .volver-versiones)
export function volverAlSelector() {
    if (!location.pathname.includes('/versiones/')) return;

    const style = document.createElement('style');
    style.textContent = `
        :where(.volver-versiones) {
            position: fixed; left: 14px; bottom: 14px; z-index: 90;
            display: inline-flex; align-items: center; gap: 6px;
            padding: 7px 12px; border-radius: 999px;
            font: 500 12px/1 ui-monospace, 'JetBrains Mono', Consolas, monospace; letter-spacing: .02em;
            color: rgba(255, 255, 255, .72); background: rgba(8, 10, 14, .72);
            border: 1px solid rgba(255, 255, 255, .14); text-decoration: none;
            transition: color .2s, border-color .2s, background-color .2s;
        }
        :where(.volver-versiones):hover, :where(.volver-versiones):focus-visible {
            color: #fff; border-color: rgba(255, 255, 255, .4); background: rgba(8, 10, 14, .92);
        }
        @media print { :where(.volver-versiones) { display: none; } }
    `;
    document.head.appendChild(style);

    const link = document.createElement('a');
    link.className = 'volver-versiones';
    link.href = '/versiones/';
    link.textContent = '← versiones';
    link.setAttribute('aria-label', 'Volver al selector de versiones');
    document.body.appendChild(link);
}

// ===== Visitas =====
// Una por sesión, para el panel privado (/admin), igual que hacía el sitio anterior. No cuenta las propias
// (el panel deja la marca «portafolio:propio») ni las de las versiones de prueba que viven en /versiones/.
export function registrarVisita() {
    if (location.pathname.includes('/versiones/')) return;
    let llegada;
    try {
        if (localStorage.getItem('portafolio:propio') || sessionStorage.getItem('portafolio:llegada')) return;
        llegada = { search: location.search, referrer: document.referrer };
        sessionStorage.setItem('portafolio:llegada', JSON.stringify(llegada));
    } catch (_) {
        return;
    }
    fetch('/api/track', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...llegada, path: location.pathname, lang: navigator.language }),
        keepalive: true,
    }).catch(() => { });
}

// Arranca todo lo común. Devuelve la promesa de la actividad de GitHub, por si la versión la dibuja.
export function iniciarSitio() {
    registrarVisita();
    formulario();
    copiarEmail();
    horaLocal();
    anio();
    volverAlSelector();
    return actividadGitHub();
}
