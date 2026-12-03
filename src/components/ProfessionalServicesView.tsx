import React, { useMemo, useState } from 'react';
import { Search, ClipboardCheck, FileSearch, BriefcaseBusiness } from 'lucide-react';
import { PROFESSIONAL_SERVICES, ServiceCategory } from '../data/professionalServices';

const categories: ServiceCategory[] = [
  'Contabilidad',
  'Auditoría y aseguramiento',
  'Certificaciones y atestiguamiento',
  'Tributario',
  'Finanzas y consultoría',
  'Laboral y nómina',
  'Forense y peritaje',
  'Comisariato y gobierno corporativo',
  'Sistemas y procesos',
];

export const ProfessionalServicesView: React.FC = () => {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<ServiceCategory | 'Todas'>('Todas');
  const [selectedId, setSelectedId] = useState(PROFESSIONAL_SERVICES[0]?.id ?? '');

  const filtered = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase();
    return PROFESSIONAL_SERVICES.filter((service) => {
      const matchesCategory = category === 'Todas' || service.category === category;
      const searchableText = [
        service.name,
        service.description,
        service.category,
        service.scopeNote,
        ...service.deliverables,
        ...service.evidence,
        ...service.procedures,
      ].join(' ').toLocaleLowerCase();
      return matchesCategory && (!normalizedQuery || searchableText.includes(normalizedQuery));
    });
  }, [query, category]);

  // Si se filtra fuera de la ficha seleccionada, mostrar una que sí coincida.
  const selected = filtered.find((service) => service.id === selectedId) ?? filtered[0] ?? null;

  return (
    <div className="space-y-5">
      <header className="ui-card p-5">
        <p className="ui-eyebrow">Portafolio de servicios</p>
        <h1 className="ui-title text-xl font-semibold mt-1">
          Servicios Profesionales del Contador Público
        </h1>
        <p className="text-xs text-slate-600 mt-2">
          Directorio organizado por áreas. Cada ficha identifica entregables, documentación base,
          procedimientos y consideraciones de alcance. La normativa aplicable debe confirmarse antes de
          aceptar cada encargo.
        </p>
        <div className="flex flex-wrap gap-2 mt-4 text-xs">
          <span className="rounded-full bg-slate-100 px-2.5 py-1 font-medium">
            {PROFESSIONAL_SERVICES.length} servicios
          </span>
          <span className="rounded-full bg-slate-100 px-2.5 py-1 font-medium">
            {categories.length} áreas profesionales
          </span>
        </div>
      </header>

      <div className="flex flex-wrap gap-2 items-center">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            className="ui-input pl-9 pr-3 py-2 text-sm w-full"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Buscar servicio, documento o procedimiento…"
            aria-label="Buscar en el catálogo de servicios"
          />
        </div>
        <select
          className="ui-input px-3 py-2 text-sm"
          value={category}
          onChange={(event) => setCategory(event.target.value as ServiceCategory | 'Todas')}
          aria-label="Filtrar por área profesional"
        >
          <option>Todas</option>
          {categories.map((item) => (
            <option key={item}>{item}</option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-5 ui-card p-2 max-h-[70vh] overflow-y-auto space-y-1">
          {filtered.map((service) => (
            <button
              key={service.id}
              type="button"
              onClick={() => setSelectedId(service.id)}
              aria-pressed={selected?.id === service.id}
              className={`w-full text-left p-3 rounded-md border transition-colors ${
                selected?.id === service.id
                  ? 'border-[#C9A34A] bg-amber-50'
                  : 'border-transparent hover:bg-slate-50'
              }`}
            >
              <p className="text-[10px] uppercase tracking-wide text-slate-500">{service.category}</p>
              <p className="text-sm font-semibold text-slate-900">{service.name}</p>
            </button>
          ))}
          {filtered.length === 0 && (
            <p className="text-sm text-slate-500 p-4">No se encontraron servicios.</p>
          )}
        </div>

        {selected ? (
          <div className="lg:col-span-7 ui-card p-5 space-y-4">
            <div>
              <p className="ui-eyebrow">{selected.category}</p>
              <h2 className="text-lg font-semibold text-[#6b1028] mt-1">{selected.name}</h2>
              <p className="text-sm text-slate-600 mt-2">{selected.description}</p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <section>
                <h3 className="text-xs font-semibold flex items-center gap-2">
                  <BriefcaseBusiness className="w-4 h-4" /> Entregables habituales
                </h3>
                <ul className="mt-2 list-disc pl-5 text-xs text-slate-600 space-y-1">
                  {selected.deliverables.map((item) => <li key={item}>{item}</li>)}
                </ul>
              </section>
              <section>
                <h3 className="text-xs font-semibold flex items-center gap-2">
                  <FileSearch className="w-4 h-4" /> Documentación base
                </h3>
                <ul className="mt-2 list-disc pl-5 text-xs text-slate-600 space-y-1">
                  {selected.evidence.map((item) => <li key={item}>{item}</li>)}
                </ul>
              </section>
            </div>

            <section>
              <h3 className="text-xs font-semibold flex items-center gap-2">
                <ClipboardCheck className="w-4 h-4" /> Procedimientos sugeridos
              </h3>
              <ol className="mt-2 list-decimal pl-5 text-xs text-slate-600 space-y-1">
                {selected.procedures.map((item) => <li key={item}>{item}</li>)}
              </ol>
            </section>

            <aside className="rounded-md bg-amber-50 border border-amber-200 p-3">
              <p className="text-xs font-semibold text-amber-900">Alcance y cautela profesional</p>
              <p className="text-xs text-amber-800 mt-1">{selected.scopeNote}</p>
            </aside>
          </div>
        ) : (
          <div className="lg:col-span-7 ui-card p-5 text-sm text-slate-500">
            Seleccione una categoría o cambie la búsqueda para consultar los servicios disponibles.
          </div>
        )}
      </div>

      <p className="text-[11px] text-slate-500">
        Catálogo de referencia profesional: la habilitación, independencia, normativa técnica y legal
        vigente, honorarios, alcance y aceptación de cada trabajo deben validarse individualmente.
      </p>
    </div>
  );
};
