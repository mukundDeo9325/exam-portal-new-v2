import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { KeyRound, Plus, Upload } from 'lucide-react';
import React, { useState } from 'react';
import { ApiError } from '../../api/client';
import { usersApi } from '../../api/endpoints';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { FileDrop } from '../../components/ui/FileDrop';
import { Input } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { Pagination } from '../../components/ui/Pagination';
import { Skeleton } from '../../components/ui/Skeleton';
import { Table } from '../../components/ui/Table';
import { useToast } from '../../components/ui/Toast';

export function AdminStudentsPage() {
  const qc = useQueryClient();
  const { pushToast } = useToast();

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [tempPasswordInfo, setTempPasswordInfo] = useState<{ email: string; password: string } | null>(null);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const usersQ = useQuery({
    queryKey: ['admin-students', page, search],
    queryFn: () => usersApi.list({ page, pageSize: 20, search: search || undefined, role: 'STUDENT' })
  });

  const createMut = useMutation({
    mutationFn: () => usersApi.create({ name, email, password, role: 'STUDENT' }),
    onSuccess: () => {
      pushToast('success', 'Student created');
      setAddOpen(false);
      setName('');
      setEmail('');
      setPassword('');
      void qc.invalidateQueries({ queryKey: ['admin-students'] });
    },
    onError: (err) => pushToast('error', err instanceof ApiError ? err.message : 'Failed to create student')
  });

  const toggleActiveMut = useMutation({
    mutationFn: ({ id, active }: { id: string; active: boolean }) => usersApi.update(id, { active }),
    onSuccess: () => {
      pushToast('success', 'Student status updated');
      void qc.invalidateQueries({ queryKey: ['admin-students'] });
    },
    onError: (err) => pushToast('error', err instanceof ApiError ? err.message : 'Update failed')
  });

  const resetMut = useMutation({
    mutationFn: async (u: { id: string; email: string }) => {
      const res = await usersApi.resetPassword(u.id);
      return { email: u.email, password: res.data.temporaryPassword };
    },
    onSuccess: (info) => {
      setTempPasswordInfo(info);
      pushToast('success', 'Temporary password generated');
    },
    onError: (err) => pushToast('error', err instanceof ApiError ? err.message : 'Reset failed')
  });

  const importMut = useMutation({
    mutationFn: (f: File) => usersApi.importCsv(f),
    onSuccess: (res) => {
      pushToast('success', `Imported ${res.data.created} student(s), skipped ${res.data.skipped}`);
      setImportOpen(false);
      setCsvFile(null);
      void qc.invalidateQueries({ queryKey: ['admin-students'] });
    },
    onError: (err) => pushToast('error', err instanceof ApiError ? err.message : 'CSV import failed')
  });

  const rows = usersQ.data?.data || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Students</h1>
        <div className="flex gap-2">
          <Button variant="secondary" size="sm" onClick={() => setImportOpen(true)}>
            <Upload className="h-4 w-4" />
            Import CSV
          </Button>
          <Button size="sm" onClick={() => setAddOpen(true)}>
            <Plus className="h-4 w-4" />
            Add Student
          </Button>
        </div>
      </div>

      <Card>
        <Input
          label="Search students"
          placeholder="Search by name or email..."
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
        />
      </Card>

      {usersQ.isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : rows.length === 0 ? (
        <EmptyState title="No students found" description="Add students individually or upload a CSV file." />
      ) : (
        <>
          <Table
            rows={rows}
            columns={[
              { key: 'name', header: 'Name', render: (u) => <span className="font-medium">{u.name}</span> },
              { key: 'email', header: 'Email', render: (u) => u.email },
              {
                key: 'active',
                header: 'Status',
                render: (u) => <Badge tone={u.active ? 'success' : 'danger'}>{u.active ? 'Active' : 'Inactive'}</Badge>
              },
              {
                key: 'actions',
                header: 'Actions',
                render: (u) => (
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => toggleActiveMut.mutate({ id: u.id, active: !u.active })}
                    >
                      {u.active ? 'Deactivate' : 'Activate'}
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => resetMut.mutate({ id: u.id, email: u.email })}
                    >
                      <KeyRound className="h-3.5 w-3.5" />
                      Reset Password
                    </Button>
                  </div>
                )
              }
            ]}
          />
          <Pagination page={page} pageSize={20} total={usersQ.data?.meta.total || 0} onPageChange={setPage} />
        </>
      )}

      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Add Student">
        <div className="space-y-4">
          <Input label="Full Name" value={name} onChange={(e) => setName(e.target.value)} />
          <Input label="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          <Input label="Initial Password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setAddOpen(false)}>
              Cancel
            </Button>
            <Button loading={createMut.isPending} onClick={() => createMut.mutate()}>
              Create Student
            </Button>
          </div>
        </div>
      </Modal>

      <Modal open={importOpen} onClose={() => setImportOpen(false)} title="Import Students CSV">
        <div className="space-y-4">
          <p className="text-xs text-slate-500">Required CSV columns: name,email,password</p>
          <FileDrop accept=".csv" label="Select students CSV file" file={csvFile} onFileSelect={setCsvFile} />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setImportOpen(false)}>
              Cancel
            </Button>
            <Button disabled={!csvFile} loading={importMut.isPending} onClick={() => csvFile && importMut.mutate(csvFile)}>
              Upload & Import
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        open={Boolean(tempPasswordInfo)}
        onClose={() => setTempPasswordInfo(null)}
        title="Temporary Password"
      >
        <div className="space-y-3 text-sm">
          <p>
            Share this one-time password with <strong>{tempPasswordInfo?.email}</strong>. They will be required to change it on next login.
          </p>
          <div className="rounded-lg bg-slate-100 p-3 font-mono text-base font-bold dark:bg-slate-800">
            {tempPasswordInfo?.password}
          </div>
          <div className="flex justify-end">
            <Button onClick={() => setTempPasswordInfo(null)}>Done</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
