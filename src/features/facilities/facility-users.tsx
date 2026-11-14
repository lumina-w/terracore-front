import { UserPhoto } from '@/components/ui/user-photo'
import type { Usuario } from '@/features/usuarios/types'

const SHOWN = 6

/** Who enters a facility, on its card: admins by role, the rest by their access. */
export function FacilityUsers({ users, bare = false }: { users: Usuario[]; bare?: boolean }) {
  const shown = users.slice(0, SHOWN)
  const rest = users.length - shown.length
  return (
    <div className="flex flex-col gap-2.5">
      {!bare && <span className="tc-eyebrow">Usuarios con acceso ({users.length})</span>}
      {users.length === 0 ? (
        <p className="m-0 rounded-lg bg-background px-3 py-2.5 text-xs text-muted-foreground">
          Nadie tiene acceso a esta sede todavía.
        </p>
      ) : (
        <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
          {shown.map((u) => (
            <li
              key={u._uuid}
              title={`${u.nombre} · ${u.rol}`}
              className="flex min-w-0 max-w-[180px] items-center gap-1.5 rounded-pill bg-background py-1 pr-2.5 pl-1"
            >
              <UserPhoto src={u.avatar} name={u.nombre} size={22} tone="brand" />
              <span className="truncate text-xs font-semibold text-foreground">{u.nombre}</span>
            </li>
          ))}
          {rest > 0 && (
            <li className="flex items-center rounded-pill bg-muted px-2.5 py-1 text-xs font-semibold text-muted-foreground">
              +{rest} más
            </li>
          )}
        </ul>
      )}
    </div>
  )
}
