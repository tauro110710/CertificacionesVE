import React, { useMemo, useState } from 'react';
import {
  Building2,
  FolderOpen,
  Plus,
  Search,
  User,
  Edit3,
  FilePlus2,
  ArrowLeft,
  Archive,
} from 'lucide-react';
import {
  Certification,
  Client,
  PersonType,
  CERTIFICATION_TYPE_LABELS,
} from '../types';
import { formatUSD } from '../utils/numberToWords';
import { CertStatusText, FeeStatusText } from './StatusIndicator';

interface ClientsViewProps {
  clients: Client[];
  certifications: Certification[];
  onSaveClient: (client: Partial<Client>, existingId?: string) => Promise<void>;
  onOpenCertification: (cert: Certification) => void;
  onNewCertificationForClient: (clientId: string) => void;
}

export const ClientsView: React.FC<ClientsViewProps> = ({
  clients,
  certifications,
  onSaveClient,
  onOpenCertification,
  onNewCertificationForClient,
}) => {
  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState<'all' | PersonType>('all');
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);
  const [editingClient, setEditingClient] = useState<Partial<Client> | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [archivingId, setArchivingId] = useState<string | null>(null);

  // El expediente admite archivo/reactivación: el campo status existía en el
  // modelo y en la API pero no había forma de cambiarlo desde la interfaz.
  const toggleArchive = async (client: Client) => {
    setArchivingId(client.id);
    setFormError(null);
    try {
      await onSaveClient(
        { status: client.status === 'archivado' ? 'activo' : 'archivado' },
        client.id
      );
    } catch (err: unknown) {
      setFormError(
        err instanceof Error ? err.message : 'No se pudo cambiar el estado del expediente.'
      );
    } finally {
      setArchivingId(null);
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return clients.filter((c) => {
      if (filterType !== 'all' && c.personType !== filterType) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.taxId.toLowerCase().includes(q) ||
        c.activity.toLowerCase().includes(q)
      );
    });
  }, [clients, search, filterType]);

  const selectedClient = useMemo(
    () => clients.find((c) => c.id === selectedClientId) || null,
    [clients, selectedClientId]
  );

  const clientCerts = useMemo(
    () =>
      selectedClient
        ? certifications.filter((c) => c.clientId === selectedClient.id)
        : [],
    [certifications, selectedClient]
  );

  const handleOpenNew = () => {
    setFormError(null);
    setEditingClient({
      personType: 'natural',
      taxId: '',
      name: '',
      tradeName: '',
      legalRepresentative: '',
      legalRepId: '',
      activity: '',
      address: '',
      phone: '',
      email: '',
      status: 'activo',
      notes: '',
    });
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingClient) return;
    setSaving(true);
    setFormError(null);
    try {
      await onSaveClient(editingClient, editingClient.id);
      setEditingClient(null);
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'No se pudo guardar el expediente.');
    } finally {
      setSaving(false);
    }
  };

  if (selectedClient) {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSelectedClientId(null)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-main)] cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Todos los Clientes</span>
            </button>
            <span className="text-[var(--border-hairline)]" aria-hidden="true">·</span>
            <h2 className="text-lg font-semibold text-[var(--text-main)]">{selectedClient.name}</h2>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={archivingId === selectedClient.id}
              onClick={() => void toggleArchive(selectedClient)}
              className="ui-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium cursor-pointer disabled:opacity-50"
            >
              <Archive className="w-3.5 h-3.5" />
              <span>
                {selectedClient.status === 'archivado' ? 'Reactivar Expediente' : 'Archivar Expediente'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setEditingClient(selectedClient)}
              className="ui-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>Editar Expediente</span>
            </button>
            <button
              type="button"
              onClick={() => onNewCertificationForClient(selectedClient.id)}
              className="ui-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold cursor-pointer"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              <span>Nueva Certificación</span>
            </button>
          </div>
        </div>

        {/* Ficha del Expediente */}
        <div className="ui-card p-6">
          {selectedClient.status === 'archivado' && (
            <p className="mb-4 inline-flex items-center gap-1.5 rounded border border-[var(--border-hairline)] bg-[var(--surface-subtle)] px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
              <Archive className="h-3 w-3" /> Expediente archivado
            </p>
          )}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 text-xs">
            <div>
              <p className="text-[var(--text-muted)]">Tipo / Identificación</p>
              <p className="font-medium text-[var(--text-main)] mt-1">
                {selectedClient.personType === 'juridica' ? 'Persona Jurídica' : 'Persona Natural'} ·{' '}
                <span className="font-mono-num">{selectedClient.taxId}</span>
              </p>
            </div>
            <div>
              <p className="text-[var(--text-muted)]">Actividad Económica / Profesión</p>
              <p className="font-medium text-[var(--text-main)] mt-1">{selectedClient.activity}</p>
            </div>
            <div>
              <p className="text-[var(--text-muted)]">Contacto</p>
              <p className="text-[var(--text-main)] mt-1">
                {selectedClient.phone || '—'} · {selectedClient.email || '—'}
              </p>
            </div>
            {selectedClient.personType === 'juridica' && (
              <div>
                <p className="text-[var(--text-muted)]">Representante Legal</p>
                <p className="text-[var(--text-main)] mt-1">
                  {selectedClient.legalRepresentative || '—'}{' '}
                  {selectedClient.legalRepId ? `(${selectedClient.legalRepId})` : ''}
                </p>
              </div>
            )}
            <div className="md:col-span-2">
              <p className="text-[var(--text-muted)]">Domicilio Fiscal</p>
              <p className="text-[var(--text-main)] mt-1">{selectedClient.address || '—'}</p>
            </div>
          </div>
          {selectedClient.notes && (
            <div className="mt-4 pt-4 border-t border-[var(--border-hairline)] text-xs text-[var(--text-muted)]">
              <strong className="text-[var(--text-main)]">Notas del expediente:</strong> {selectedClient.notes}
            </div>
          )}
        </div>

        {/* Certificaciones del Cliente */}
        <div className="ui-card overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[var(--border-hairline)] flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[var(--text-main)]">
              Historial de Certificaciones en Expediente ({clientCerts.length})
            </h3>
          </div>
          {clientCerts.length === 0 ? (
            <div className="p-8 text-center text-xs text-[var(--text-muted)]">
              Este cliente aún no tiene certificaciones registradas.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[var(--surface-subtle)] border-b border-[var(--border-hairline)] text-[var(--text-muted)]">
                    <th className="py-2.5 px-4 font-medium">Folio</th>
                    <th className="py-2.5 px-4 font-medium">Tipo</th>
                    <th className="py-2.5 px-4 font-medium">Período</th>
                    <th className="py-2.5 px-4 font-medium text-right">Neto USD</th>
                    <th className="py-2.5 px-4 font-medium">Estado</th>
                    <th className="py-2.5 px-4 font-medium">Honorarios</th>
                    <th className="py-2.5 px-4 text-right font-medium">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-hairline)]">
                  {clientCerts.map((cert) => (
                    <tr key={cert.id} className="hover:bg-[var(--surface-subtle)]">
                      <td className="py-2.5 px-4 font-mono-num font-medium text-[var(--accent-link)]">
                        {cert.certificateNumber || cert.draftCode}
                      </td>
                      <td className="py-2.5 px-4 text-[var(--text-main)]">
                        {CERTIFICATION_TYPE_LABELS[cert.type]}
                      </td>
                      <td className="py-2.5 px-4 font-mono-num text-[var(--text-muted)]">
                        {cert.periodStart} al {cert.periodEnd}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono-num font-medium text-[var(--text-main)]">
                        USD {formatUSD(cert.totalNetUsd)}
                      </td>
                      <td className="py-2.5 px-4">
                        <CertStatusText status={cert.status} />
                      </td>
                      <td className="py-2.5 px-4">
                        <FeeStatusText status={cert.fee.paymentStatus} />
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => onOpenCertification(cert)}
                          className="text-xs font-medium text-[var(--accent-link)] hover:underline cursor-pointer"
                        >
                          Abrir
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-[var(--text-main)]">
            Registro de Clientes y Expedientes
          </h2>
          <p className="text-xs text-[var(--text-muted)]">
            Personas naturales y jurídicas con historial centralizado de certificaciones y documentos.
          </p>
        </div>

        <button
          type="button"
          onClick={handleOpenNew}
          className="ui-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Registrar Cliente</span>
        </button>
      </div>

      {/* Formulario de Cliente */}
      {editingClient && (
        <form onSubmit={handleFormSubmit} className="ui-card p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-3">
            <h3 className="text-sm font-semibold text-[var(--text-main)]">
              {editingClient.id ? 'Actualizar Expediente de Cliente' : 'Nuevo Expediente de Cliente'}
            </h3>
            <button
              type="button"
              onClick={() => setEditingClient(null)}
              className="text-xs text-[var(--text-muted)] hover:text-[var(--text-main)] cursor-pointer"
            >
              Cancelar
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                Personalidad Jurídica
              </label>
              <select
                value={editingClient.personType || 'natural'}
                onChange={(e) =>
                  setEditingClient((prev) => ({
                    ...prev!,
                    personType: e.target.value as PersonType,
                  }))
                }
                className="ui-input w-full px-3 py-2 text-xs"
              >
                <option value="natural">Persona Natural</option>
                <option value="juridica">Persona Jurídica</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                Cédula o RIF *
              </label>
              <input
                required
                type="text"
                value={editingClient.taxId || ''}
                onChange={(e) =>
                  setEditingClient((prev) => ({ ...prev!, taxId: e.target.value }))
                }
                placeholder="Ej. V-18.492.310 o J-41209876-2"
                className="ui-input w-full px-3 py-2 text-xs font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                Nombre Completo o Razón Social *
              </label>
              <input
                required
                type="text"
                value={editingClient.name || ''}
                onChange={(e) =>
                  setEditingClient((prev) => ({ ...prev!, name: e.target.value }))
                }
                className="ui-input w-full px-3 py-2 text-xs"
              />
            </div>
          </div>

          {editingClient.personType === 'juridica' && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                  Nombre Comercial
                </label>
                <input
                  type="text"
                  value={editingClient.tradeName || ''}
                  onChange={(e) =>
                    setEditingClient((prev) => ({ ...prev!, tradeName: e.target.value }))
                  }
                  className="ui-input w-full px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                  Representante Legal
                </label>
                <input
                  type="text"
                  value={editingClient.legalRepresentative || ''}
                  onChange={(e) =>
                    setEditingClient((prev) => ({
                      ...prev!,
                      legalRepresentative: e.target.value,
                    }))
                  }
                  className="ui-input w-full px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                  C.I. del Representante
                </label>
                <input
                  type="text"
                  value={editingClient.legalRepId || ''}
                  onChange={(e) =>
                    setEditingClient((prev) => ({ ...prev!, legalRepId: e.target.value }))
                  }
                  className="ui-input w-full px-3 py-2 text-xs font-mono-num"
                />
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                Actividad Económica / Profesión
              </label>
              <input
                type="text"
                value={editingClient.activity || ''}
                onChange={(e) =>
                  setEditingClient((prev) => ({ ...prev!, activity: e.target.value }))
                }
                className="ui-input w-full px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">Teléfono</label>
              <input
                type="text"
                value={editingClient.phone || ''}
                onChange={(e) =>
                  setEditingClient((prev) => ({ ...prev!, phone: e.target.value }))
                }
                className="ui-input w-full px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                Correo Electrónico
              </label>
              <input
                type="email"
                value={editingClient.email || ''}
                onChange={(e) =>
                  setEditingClient((prev) => ({ ...prev!, email: e.target.value }))
                }
                className="ui-input w-full px-3 py-2 text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                Dirección Fiscal
              </label>
              <input
                type="text"
                value={editingClient.address || ''}
                onChange={(e) =>
                  setEditingClient((prev) => ({ ...prev!, address: e.target.value }))
                }
                className="ui-input w-full px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                Notas del Expediente
              </label>
              <input
                type="text"
                value={editingClient.notes || ''}
                onChange={(e) =>
                  setEditingClient((prev) => ({ ...prev!, notes: e.target.value }))
                }
                className="ui-input w-full px-3 py-2 text-xs"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            {formError && (
              <p className="flex-1 text-xs text-[var(--status-err)] self-center">{formError}</p>
            )}
            <button
              type="button"
              onClick={() => setEditingClient(null)}
              className="px-4 py-2 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-main)] cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="ui-btn-primary px-4 py-2 text-xs font-semibold disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Guardando...' : 'Guardar Expediente'}
            </button>
          </div>
        </form>
      )}

      {/* Filtros */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[240px] max-w-md">
          <Search className="w-3.5 h-3.5 text-[var(--text-subtle)] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por nombre, RIF, cédula o actividad..."
            className="ui-input w-full pl-9 pr-3 py-2 text-xs"
          />
        </div>

        <div className="flex items-center gap-1 p-1 bg-[var(--surface-subtle)] border border-[var(--border-hairline)] rounded-lg">
          {(
            [
              ['all', 'Todos'],
              ['natural', 'Personas Naturales'],
              ['juridica', 'Personas Jurídicas'],
            ] as ['all' | PersonType, string][]
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setFilterType(k)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                filterType === k
                  ? 'bg-[var(--surface-card)] text-[var(--text-main)] shadow-sm'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {formError && (
        <p className="text-xs text-[var(--status-err)] border-l-2 border-[var(--status-err)] pl-2">
          {formError}
        </p>
      )}

      {/* Tabla de Clientes */}
      <div className="ui-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[var(--surface-subtle)] border-b border-[var(--border-hairline)] text-[var(--text-muted)]">
                <th className="py-2.5 px-4 font-medium">Cliente / Razón Social</th>
                <th className="py-2.5 px-4 font-medium">Cédula / RIF</th>
                <th className="py-2.5 px-4 font-medium">Actividad</th>
                <th className="py-2.5 px-4 font-medium text-right">Certificaciones</th>
                <th className="py-2.5 px-4 text-right font-medium">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hairline)]">
              {filtered.map((client) => {
                const count = certifications.filter((c) => c.clientId === client.id).length;
                return (
                  <tr key={client.id} className="hover:bg-[var(--surface-subtle)]">
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2.5">
                        {client.personType === 'juridica' ? (
                          <Building2 className="w-4 h-4 text-[var(--text-subtle)] shrink-0" />
                        ) : (
                          <User className="w-4 h-4 text-[var(--text-subtle)] shrink-0" />
                        )}
                        <div>
                          <p className="font-medium text-[var(--text-main)]">
                            {client.name}
                            {client.status === 'archivado' && (
                              <span className="ml-2 inline-flex items-center gap-1 rounded bg-[var(--surface-subtle)] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                                <Archive className="h-2.5 w-2.5" /> Archivado
                              </span>
                            )}
                          </p>
                          <p className="text-[11px] text-[var(--text-muted)]">
                            {client.personType === 'juridica' ? 'Persona Jurídica' : 'Persona Natural'}{' '}
                            · {client.email || client.phone || 'Sin contacto'}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono-num text-[var(--text-main)] whitespace-nowrap">
                      {client.taxId}
                    </td>
                    <td className="py-3 px-4 text-[var(--text-muted)] max-w-xs truncate">
                      {client.activity}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num text-[var(--text-main)]">
                      {count}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap space-x-3">
                      <button
                        type="button"
                        onClick={() => setSelectedClientId(client.id)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent-link)] hover:underline cursor-pointer"
                      >
                        <FolderOpen className="w-3.5 h-3.5" />
                        <span>Expediente</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onNewCertificationForClient(client.id)}
                        disabled={client.status === 'archivado'}
                        title={
                          client.status === 'archivado'
                            ? 'Reactive el expediente para certificar'
                            : undefined
                        }
                        className="text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-main)] cursor-pointer disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        + Certificar
                      </button>
                      <button
                        type="button"
                        disabled={archivingId === client.id}
                        onClick={() => void toggleArchive(client)}
                        className="text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-main)] cursor-pointer disabled:opacity-40"
                      >
                        {client.status === 'archivado' ? 'Reactivar' : 'Archivar'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
