import React, { useMemo, useState } from 'react';
import {
  Building2,
  Mail,
  Pencil,
  Phone,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { deleteDepartment, saveDepartment } from '../lib/db';
import { isClosedStatus } from '../lib/format';
import type { MailRecord, StaDepartment } from '../types/mail';

interface DirectoryViewProps {
  departments: StaDepartment[];
  mails: MailRecord[];
  onDepartmentsChanged: (next: StaDepartment[]) => void;
}

const EMPTY_FORM: Omit<StaDepartment, 'id'> = {
  code: '',
  name: '',
  headName: '',
  email: '',
  phone: '',
  officeLocation: '',
  defaultSlaDays: 3,
};

export const DirectoryView: React.FC<DirectoryViewProps> = ({
  departments,
  mails,
  onDepartmentsChanged,
}) => {
  const [search, setSearch] = useState('');
  const [editingDept, setEditingDept] = useState<StaDepartment | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [form, setForm] = useState<Omit<StaDepartment, 'id'>>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [confirmDelete, setConfirmDelete] = useState<StaDepartment | null>(
    null
  );

  const mailCountsByDept = useMemo(() => {
    const map = new Map<string, { total: number; open: number }>();
    for (const m of mails) {
      const key = m.assignedDepartmentId || m.assignedService;
      const cur = map.get(key) ?? { total: 0, open: 0 };
      cur.total += 1;
      if (!isClosedStatus(m.status)) cur.open += 1;
      map.set(key, cur);
      if (m.assignedDepartmentId && m.assignedService !== m.assignedDepartmentId) {
        const byName = map.get(m.assignedService) ?? { total: 0, open: 0 };
        byName.total += 1;
        if (!isClosedStatus(m.status)) byName.open += 1;
        map.set(m.assignedService, byName);
      }
    }
    return map;
  }, [mails]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return departments;
    return departments.filter((d) =>
      [d.code, d.name, d.headName, d.email, d.phone, d.officeLocation]
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [departments, search]);

  const openCreate = () => {
    setEditingDept(null);
    setForm(EMPTY_FORM);
    setErrorMsg('');
    setIsCreating(true);
  };

  const openEdit = (dept: StaDepartment) => {
    setIsCreating(false);
    setEditingDept(dept);
    setForm({
      code: dept.code,
      name: dept.name,
      headName: dept.headName,
      email: dept.email,
      phone: dept.phone,
      officeLocation: dept.officeLocation,
      defaultSlaDays: dept.defaultSlaDays,
    });
    setErrorMsg('');
  };

  const closeModal = () => {
    setIsCreating(false);
    setEditingDept(null);
    setErrorMsg('');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || !form.code.trim()) {
      setErrorMsg('Le code et le nom du département sont obligatoires.');
      return;
    }
    setSaving(true);
    setErrorMsg('');
    try {
      const payload: StaDepartment = {
        id: editingDept?.id ?? `dept-${crypto.randomUUID().slice(0, 8)}`,
        code: form.code.trim().toUpperCase(),
        name: form.name.trim(),
        headName: form.headName.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        officeLocation: form.officeLocation.trim(),
        defaultSlaDays: Math.max(1, Number(form.defaultSlaDays) || 3),
      };
      const updated = await saveDepartment(payload);
      onDepartmentsChanged(updated);
      closeModal();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Erreur lors de la sauvegarde du département.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDelete) return;
    const updated = await deleteDepartment(confirmDelete.id);
    setConfirmDelete(null);
    onDepartmentsChanged(updated);
  };

  return (
    <div className="space-y-5">
      {/* Header Toolbar */}
      <div className="rounded-md border border-slate-200 bg-white p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Annuaire électronique des départements STA
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Gérez les services destinataires, leurs responsables, adresses
            e-mail de notification et délais standards de traitement.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher département, code, contact..."
              className="w-64 rounded-md border border-slate-300 bg-white pl-8 pr-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none"
            />
          </div>

          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 rounded-md bg-blue-800 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-900 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Ajouter un département
          </button>
        </div>
      </div>

      {/* Directory Table */}
      <div className="rounded-md border border-slate-200 bg-white overflow-hidden">
        {filtered.length === 0 ? (
          <div className="py-12 px-6 text-center">
            <Building2 className="w-8 h-8 text-slate-400 mx-auto mb-2" />
            <p className="text-sm font-medium text-slate-800">
              Aucun département STA trouvé.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[12px] font-semibold text-slate-600">
                  <th className="py-2.5 px-4 whitespace-nowrap">Code</th>
                  <th className="py-2.5 px-3">Département &amp; Localisation</th>
                  <th className="py-2.5 px-3">Responsable</th>
                  <th className="py-2.5 px-3">Coordonnées</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">
                    Délai SLA
                  </th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">
                    Dossiers actifs
                  </th>
                  <th className="py-2.5 px-4 text-right whitespace-nowrap">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {filtered.map((dept) => {
                  const counts =
                    mailCountsByDept.get(dept.id) ??
                    mailCountsByDept.get(dept.name) ?? { total: 0, open: 0 };
                  return (
                    <tr
                      key={dept.id}
                      className="hover:bg-slate-50 transition-colors"
                    >
                      <td className="py-3 px-4 font-mono font-semibold text-blue-800 whitespace-nowrap">
                        {dept.code}
                      </td>
                      <td className="py-3 px-3 min-w-[210px]">
                        <div className="font-semibold text-slate-900">
                          {dept.name}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {dept.officeLocation || 'Siège STA'}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-slate-800 whitespace-nowrap">
                        {dept.headName || '—'}
                      </td>
                      <td className="py-3 px-3 space-y-0.5">
                        {dept.email && (
                          <div className="flex items-center gap-1.5 font-mono text-[11px] text-slate-700">
                            <Mail className="w-3 h-3 text-slate-400 shrink-0" />
                            <span>{dept.email}</span>
                          </div>
                        )}
                        {dept.phone && (
                          <div className="flex items-center gap-1.5 font-mono text-[11px] text-slate-500">
                            <Phone className="w-3 h-3 text-slate-400 shrink-0" />
                            <span>{dept.phone}</span>
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {dept.defaultSlaDays} j
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        <span className="font-semibold text-slate-900">
                          {counts.open}
                        </span>
                        <span className="text-slate-400"> / {counts.total}</span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEdit(dept)}
                            className="rounded p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                            title="Modifier"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDelete(dept)}
                            className="rounded p-1.5 text-red-700 hover:bg-red-50 cursor-pointer"
                            title="Supprimer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit Modal */}
      {(isCreating || editingDept) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={handleSave}
            className="w-full max-w-lg rounded-lg border border-slate-200 bg-white p-6 shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-base font-semibold text-slate-900">
                {editingDept
                  ? `Modifier : ${editingDept.name}`
                  : 'Nouveau département STA'}
              </h3>
              <button
                type="button"
                onClick={closeModal}
                className="rounded p-1 text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Code *
                </label>
                <input
                  type="text"
                  value={form.code}
                  onChange={(e) => setForm({ ...form, code: e.target.value })}
                  placeholder="Ex : VN"
                  required
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-mono uppercase text-slate-900 focus:border-blue-700 focus:outline-none"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Nom du département *
                </label>
                <input
                  type="text"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="Ex : Département Véhicules Neufs"
                  required
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Responsable / Contact
                </label>
                <input
                  type="text"
                  value={form.headName}
                  onChange={(e) =>
                    setForm({ ...form, headName: e.target.value })
                  }
                  placeholder="Nom et fonction"
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Délai standard (jours)
                </label>
                <input
                  type="number"
                  min={1}
                  max={90}
                  value={form.defaultSlaDays}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      defaultSlaDays: Number(e.target.value) || 3,
                    })
                  }
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-mono tabular-nums text-slate-900 focus:border-blue-700 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Courriel professionnel
                </label>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  placeholder="service@sta.local"
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Téléphone / Poste interne
                </label>
                <input
                  type="text"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  placeholder="Ex : Poste 115"
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Bureau / Localisation physique
              </label>
              <input
                type="text"
                value={form.officeLocation}
                onChange={(e) =>
                  setForm({ ...form, officeLocation: e.target.value })
                }
                placeholder="Bâtiment, étage ou annexe"
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
              />
            </div>

            {errorMsg && (
              <p className="text-xs text-red-700">{errorMsg}</p>
            )}

            <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
              <button
                type="button"
                onClick={closeModal}
                className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-md bg-blue-800 px-4 py-2 text-xs font-medium text-white hover:bg-blue-900 disabled:opacity-60 cursor-pointer"
              >
                {saving ? 'Enregistrement...' : 'Enregistrer'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Confirm Delete */}
      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white p-6 shadow-xl">
            <h3 className="text-base font-semibold text-slate-900">
              Supprimer ce département de l’annuaire ?
            </h3>
            <p className="mt-2 text-sm text-slate-600">
              Voulez-vous supprimer{' '}
              <strong>
                {confirmDelete.code} — {confirmDelete.name}
              </strong>{' '}
              de l’annuaire STA ? Les courriers déjà archivés conserveront leur
              libellé historique.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="rounded-md bg-red-700 px-4 py-2 text-xs font-medium text-white hover:bg-red-800 cursor-pointer"
              >
                Supprimer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
