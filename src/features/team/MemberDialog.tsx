'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import {
  createUserSchema,
  ROLE_LABELS,
  ROLES,
  updateUserSchema,
  type CreateUserInput,
  type TeamMember,
  type UpdateUserInput,
} from '@/shared'
import { CircleAlert } from 'lucide-react'
import { useForm, type Resolver } from 'react-hook-form'
import type { z } from 'zod'
import { applyServerErrors } from '@/components/form/applyServerErrors'
import { SelectField } from '@/components/form/SelectField'
import { SwitchField } from '@/components/form/SwitchField'
import { TextField } from '@/components/form/TextField'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { useCreateMember, useUpdateMember } from './useTeam'

const ROLE_OPTIONS = ROLES.map((r) => ({ value: r, label: ROLE_LABELS[r] }))

export type MemberDialogState = { mode: 'closed' } | { mode: 'create' } | { mode: 'edit'; member: TeamMember }

function FormError({ message }: { message?: string }) {
  if (!message) return null
  return (
    <p
      role="alert"
      className="flex items-start gap-2.5 rounded-lg border border-plasma/30 bg-plasma/[0.08] px-3.5 py-3 text-sm text-ember-soft"
    >
      <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-plasma" />
      {message}
    </p>
  )
}

function CreateMemberForm({ onDone }: { onDone(): void }) {
  const create = useCreateMember()
  const { control, handleSubmit, setError, formState } = useForm<CreateUserInput>({
    resolver: zodResolver(createUserSchema),
    defaultValues: { name: '', email: '', role: 'STAFF', password: '' },
  })

  const onSubmit = handleSubmit((values) =>
    create.mutateAsync(values).then(onDone, (error: unknown) =>
      applyServerErrors(error, setError, ['name', 'email', 'role', 'password'], { EMAIL_TAKEN: 'email' }),
    ),
  )

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <TextField control={control} name="name" label="Full name" autoComplete="off" autoFocus />
      <TextField control={control} name="email" label="Email" type="email" autoComplete="off" />
      <SelectField control={control} name="role" label="Role" options={ROLE_OPTIONS} />
      <TextField
        control={control}
        name="password"
        label="Temporary password"
        type="password"
        autoComplete="new-password"
        hint="At least 8 characters. Share it with them privately."
      />
      <FormError message={formState.errors.root?.server?.message} />
      <div className="mt-2 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="secondary" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" loading={create.isPending}>
          Add member
        </Button>
      </div>
    </form>
  )
}

/** Form state for editing: every field present; an empty password means "keep the current one". */
type EditValues = z.input<typeof updateUserSchema>

const baseEditResolver = zodResolver(updateUserSchema)
const editResolver: Resolver<EditValues, unknown, UpdateUserInput> = (values, context, options) =>
  baseEditResolver({ ...values, password: values.password ? values.password : undefined }, context, options)

function EditMemberForm({ member, isSelf, onDone }: { member: TeamMember; isSelf: boolean; onDone(): void }) {
  const update = useUpdateMember()
  const { control, handleSubmit, setError, formState } = useForm<EditValues, unknown, UpdateUserInput>({
    resolver: editResolver,
    defaultValues: { name: member.name, role: member.role, active: member.active, password: '' },
  })

  const onSubmit = handleSubmit((values) => {
    // Send only what changed
    const dirty = formState.dirtyFields
    const input: UpdateUserInput = {}
    if (dirty.name) input.name = values.name
    if (dirty.role) input.role = values.role
    if (dirty.active) input.active = values.active
    if (values.password) input.password = values.password
    if (!Object.keys(input).length) return onDone()
    return update.mutateAsync({ id: member.id, input }).then(onDone, (error: unknown) =>
      applyServerErrors(error, setError, ['name', 'role', 'active', 'password']),
    )
  })

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <div className="rounded-lg border border-white/[0.08] bg-coal px-3.5 py-2.5 text-sm">
        <span className="text-mist">Email </span>
        <span className="break-all text-ice">{member.email}</span>
      </div>
      <TextField control={control} name="name" label="Full name" autoComplete="off" autoFocus />
      <SelectField
        control={control}
        name="role"
        label="Role"
        options={ROLE_OPTIONS}
        disabled={isSelf}
        hint={isSelf ? 'You can’t change your own role.' : undefined}
      />
      <SwitchField
        control={control}
        name="active"
        label="Active"
        description={
          isSelf ? 'You can’t disable your own account.' : 'Disabled members can’t sign in and are signed out now.'
        }
        disabled={isSelf}
      />
      <TextField
        control={control}
        name="password"
        label="New password"
        type="password"
        autoComplete="new-password"
        hint="Leave empty to keep the current password."
      />
      <FormError message={formState.errors.root?.server?.message} />
      <div className="mt-2 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="secondary" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" loading={update.isPending} disabled={!formState.isDirty}>
          Save changes
        </Button>
      </div>
    </form>
  )
}

export function MemberDialog({
  state,
  currentUserId,
  onClose,
}: {
  state: MemberDialogState
  currentUserId?: string
  onClose(): void
}) {
  const open = state.mode !== 'closed'
  const isEdit = state.mode === 'edit'
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={isEdit ? `Edit ${state.member.name}` : 'Add team member'}
      description={isEdit ? 'Change their name, role, access or password.' : 'They can sign in right away.'}
    >
      {state.mode === 'create' ? <CreateMemberForm onDone={onClose} /> : null}
      {state.mode === 'edit' ? (
        <EditMemberForm
          key={state.member.id}
          member={state.member}
          isSelf={state.member.id === currentUserId}
          onDone={onClose}
        />
      ) : null}
    </Dialog>
  )
}
