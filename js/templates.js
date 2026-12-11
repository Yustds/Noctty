// ==========================================
// Plantillas académicas rápidas
// ==========================================
import { generateId } from './store.js';

const b = (type, text = '', data = {}) => ({ id: generateId(), type, text, data });
const today = () => new Date().toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

export const TEMPLATES = [
    {
        id: 'blank',
        name: 'Apunte en blanco',
        description: 'Empieza desde cero con una página limpia.',
        icon: 'file',
        color: '#64748b',
        title: '',
        build: () => [b('p')]
    },
    {
        id: 'class',
        name: 'Apunte de clase',
        description: 'Fecha, tema, ideas principales y tareas pendientes.',
        icon: 'notebook-pen',
        color: '#3b82f6',
        title: 'Clase: ',
        build: () => [
            b('callout', `<b>Fecha:</b> ${today()}<br><b>Profesor(a):</b> `, { variant: 'info' }),
            b('h2', 'Tema de la clase'),
            b('p'),
            b('h2', 'Ideas principales'),
            b('ul', ''),
            b('h2', 'Pendientes'),
            b('todo', 'Repasar el tema antes de la próxima clase', { checked: false })
        ]
    },
    {
        id: 'cornell',
        name: 'Método Cornell',
        description: 'Preguntas clave, notas detalladas y resumen final.',
        icon: 'layout-panel-left',
        color: '#a855f7',
        title: 'Cornell: ',
        build: () => [
            b('callout', 'Divide la hoja: a la izquierda escribe <b>preguntas o palabras clave</b>, a la derecha tus <b>notas</b>. Al final, resume con tus palabras.', { variant: 'definition' }),
            b('table', '', {
                header: true,
                rows: [
                    ['Preguntas / Palabras clave', 'Notas de clase'],
                    ['¿…?', ''],
                    ['', ''],
                    ['', '']
                ]
            }),
            b('h2', 'Resumen'),
            b('p')
        ]
    },
    {
        id: 'exam',
        name: 'Resumen de parcial',
        description: 'Temas, fórmulas clave, ejercicios tipo y alertas de examen.',
        icon: 'graduation-cap',
        color: '#ef4444',
        title: 'Resumen Parcial: ',
        build: () => [
            b('callout', '<b>Fecha del parcial:</b> <br><b>Temas que entran:</b> ', { variant: 'exam' }),
            b('h2', 'Temas'),
            b('todo', 'Tema 1', { checked: false }),
            b('todo', 'Tema 2', { checked: false }),
            b('h2', 'Fórmulas clave'),
            b('math', 'f(x) = \\int_a^b g(t)\\,dt', {}),
            b('h2', 'Definiciones'),
            b('callout', '<b>Concepto:</b> definición…', { variant: 'definition' }),
            b('h2', 'Ejercicios tipo'),
            b('ol', ''),
            b('callout', 'Errores frecuentes a evitar en el examen.', { variant: 'warning' })
        ]
    },
    {
        id: 'lab',
        name: 'Informe de laboratorio',
        description: 'Objetivo, materiales, procedimiento, datos y conclusiones.',
        icon: 'flask-conical',
        color: '#22c55e',
        title: 'Laboratorio: ',
        build: () => [
            b('h2', 'Objetivo'),
            b('p'),
            b('h2', 'Marco teórico'),
            b('p'),
            b('h2', 'Materiales'),
            b('todo', '', { checked: false }),
            b('h2', 'Procedimiento'),
            b('ol', ''),
            b('h2', 'Datos y resultados'),
            b('table', '', { header: true, rows: [['Medición', 'Valor', 'Unidad'], ['', '', ''], ['', '', '']] }),
            b('h2', 'Análisis'),
            b('p'),
            b('h2', 'Conclusiones'),
            b('p')
        ]
    },
    {
        id: 'code',
        name: 'Apunte de programación',
        description: 'Concepto, ejemplo de código y complejidad.',
        icon: 'code-xml',
        color: '#14b8a6',
        title: '',
        build: () => [
            b('h2', 'Concepto'),
            b('p'),
            b('h2', 'Ejemplo'),
            b('code', 'def ejemplo(n):\n    return n * 2', { lang: 'python', plain: true }),
            b('callout', '<b>Complejidad:</b> O(n)', { variant: 'formula' }),
            b('h2', 'Notas'),
            b('ul', '')
        ]
    }
];

export function buildTemplate(id) {
    const tpl = TEMPLATES.find(t => t.id === id) || TEMPLATES[0];
    return { title: tpl.title, content: tpl.build() };
}
