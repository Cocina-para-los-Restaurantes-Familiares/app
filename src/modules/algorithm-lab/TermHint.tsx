import React from 'react';
import { BookOpen, ChevronDown, ChevronUp, HelpCircle } from 'lucide-react';

interface TermHintProps {
  text: string;
}

/**
 * Muestra un ícono compacto de ayuda con explicación en lenguaje sencillo al pasar el cursor.
 */
export const TermHint: React.FC<TermHintProps> = ({ text }) => (
  <span className="group relative inline-flex items-center align-middle ml-1">
    <HelpCircle
      className="h-3.5 w-3.5 text-slate-400 hover:text-amber-300 cursor-help transition-colors"
      aria-label={text}
    />
    <span className="pointer-events-none absolute bottom-full left-1/2 z-40 mb-1.5 hidden w-60 -translate-x-1/2 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-[11px] font-normal leading-snug text-slate-200 shadow-xl group-hover:block">
      {text}
    </span>
  </span>
);

export const PRESENTATION_GLOSSARY: ReadonlyArray<{ term: string; meaning: string }> = [
  {
    term: 'Orden de Llegada (FIFO)',
    meaning: 'Atiende los platos estrictamente según el orden en que entran, sin agrupar lotes ni buscar estaciones libres.',
  },
  {
    term: 'Planificación Inteligente (FJSSP)',
    meaning: 'Reordena tareas, agrupa platos iguales (lotes) y usa estaciones de respaldo para terminar antes y sincronizar mesas.',
  },
  {
    term: 'Makespan (Tiempo Total)',
    meaning: 'Minutos totales desde que empieza el primer plato hasta que sale el último de todo el lote.',
  },
  {
    term: 'Dispersión por Mesa (SLACK)',
    meaning: 'Diferencia en minutos entre el primer y último plato de una misma mesa; busca que coman juntos (objetivo ≤ 5 min).',
  },
  {
    term: 'Modelo Predictivo FM (k=6)',
    meaning: 'Modelo de aprendizaje (Factorization Machine) que ajusta cuánto tarda cada plato según la congestión real de cocina.',
  },
  {
    term: 'MAE (Error Promedio)',
    meaning: 'Cuántos minutos se equivoca en promedio el modelo al predecir, comparado contra usar solo el tiempo fijo de receta.',
  },
  {
    term: 'R² (Precisión) y Respaldo',
    meaning: 'Qué tanto explica el modelo la realidad (0 a 1). Si baja de 0.45, el sistema vuelve automáticamente al tiempo base por seguridad.',
  },
  {
    term: 'Mediana y P90 de Espera',
    meaning: 'La mediana es la espera típica (50% de mesas); el P90 muestra el peor caso habitual (90% atendidas antes de ese tiempo).',
  },
  {
    term: 'DAG / Lotes / FB (Respaldo)',
    meaning: 'DAG es el orden obligatorio de pasos de una receta; Lote agrupa cocciones iguales; FB indica envío a estación alternativa.',
  },
];

interface PresentationGlossaryProps {
  open: boolean;
  onToggle: () => void;
}

/**
 * Panel colapsable con definiciones breves en lenguaje cotidiano para apoyar la presentación.
 */
export const PresentationGlossary: React.FC<PresentationGlossaryProps> = ({ open, onToggle }) => (
  <div className="rounded-xl border border-slate-800 bg-slate-950/70">
    <button
      type="button"
      onClick={onToggle}
      className="flex w-full items-center justify-between px-3.5 py-2 text-xs font-semibold text-amber-300 hover:bg-slate-900/60 rounded-xl transition"
    >
      <span className="flex items-center gap-2">
        <BookOpen className="h-3.5 w-3.5" />
        Guía rápida para explicar cada término en la exposición
      </span>
      {open ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
    </button>
    {open && (
      <div className="grid grid-cols-1 gap-2 border-t border-slate-800 p-3 sm:grid-cols-2 lg:grid-cols-3">
        {PRESENTATION_GLOSSARY.map((item) => (
          <div key={item.term} className="rounded-lg border border-slate-800/80 bg-slate-900/70 p-2.5">
            <div className="text-[11px] font-bold text-white">{item.term}</div>
            <div className="mt-0.5 text-[11px] leading-snug text-slate-300">{item.meaning}</div>
          </div>
        ))}
      </div>
    )}
  </div>
);
