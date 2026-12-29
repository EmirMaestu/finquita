import { formatMoney } from "@mostrador/shared";
import { UserPlus, Users } from "lucide-react";
import { useEffect, useState } from "react";
import { useMe } from "../../app/session";
import { createCustomerLocal, localBalance, searchCustomers } from "../../data/customers";
import type { LocalCustomer } from "../../data/types";
import { Avatar } from "../../ui/Avatar";
import { Button } from "../../ui/Button";
import { cx } from "../../ui/cx";
import { TextField } from "../../ui/Field";
import { List, Row } from "../../ui/List";
import { Notice } from "../../ui/Notice";
import { SearchField } from "../../ui/SearchField";
import { Sheet } from "../../ui/Sheet";
import { EmptyState } from "../../ui/States";

/** F5: asignar cliente o fiado. Buscar o crear con dos campos. */
export function CustomerPicker({
  onPick,
  onClear,
  current,
  onClose,
}: {
  onPick: (c: LocalCustomer) => void;
  onClear: () => void;
  current: string | null;
  onClose: () => void;
}) {
  const me = useMe();
  const [q, setQ] = useState("");
  const [list, setList] = useState<(LocalCustomer & { balance: number })[]>([]);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  useEffect(() => {
    void (async () => {
      const found = await searchCustomers(q);
      setList(
        await Promise.all(found.map(async (c) => ({ ...c, balance: await localBalance(c) }))),
      );
    })();
  }, [q]);
  const create = async () => {
    if (!me || !name.trim()) return;
    onPick(await createCustomerLocal(me.member.id, { name, phone }));
  };
  return (
    <Sheet
      open
      onClose={onClose}
      title="Asignar cliente o fiado"
      footer={
        creating ? (
          <>
            <Button variant="outline" onClick={() => setCreating(false)}>
              Volver
            </Button>
            <Button disabled={!name.trim()} onClick={create}>
              Crear y asignar
            </Button>
          </>
        ) : (
          <>
            {current && (
              <Button variant="ghost" onClick={onClear}>
                Quitar cliente
              </Button>
            )}
            <Button
              variant="outline"
              icon={<UserPlus />}
              onClick={() => {
                setName(q);
                setCreating(true);
              }}
            >
              Nuevo cliente
            </Button>
          </>
        )
      }
    >
      {creating ? (
        <div className="flex flex-col gap-5">
          <TextField
            label="Nombre o apodo"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Rosa Giménez"
            autoFocus
          />
          <TextField
            label="Teléfono"
            inputMode="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="Opcional"
          />
          <Notice tone="neutral">
            Arranca con límite de fiado $ 0: lo sube un encargado o el dueño. Mientras tanto,
            {me?.pinEnabled
              ? " fiarle pide PIN."
              : " se le puede fiar y le llega un aviso al dueño."}
          </Notice>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <SearchField
            label="Buscar cliente"
            value={q}
            onChange={setQ}
            placeholder="Nombre, apodo o teléfono"
          />
          {list.length ? (
            <List divided label="Clientes">
              {list.map((c) => (
                <Row
                  key={c.id}
                  leading={<Avatar name={c.name} />}
                  title={c.name}
                  selected={c.id === current}
                  detail={
                    <>
                      Límite {formatMoney(c.creditLimitCents)}
                      {c.overdueCents ? (
                        <span className="font-semibold text-peligro">
                          {" "}
                          · vencido {formatMoney(c.overdueCents)}
                        </span>
                      ) : null}
                    </>
                  }
                  trailing={
                    <span
                      className={cx(
                        c.overdueCents ? "text-peligro" : c.balance < 0 ? "text-exito" : undefined,
                      )}
                    >
                      {formatMoney(c.balance)}
                    </span>
                  }
                  trailingDetail={c.balance > 0 ? "debe" : c.balance < 0 ? "a favor" : undefined}
                  onClick={() => onPick(c)}
                />
              ))}
            </List>
          ) : (
            <EmptyState
              small
              icon={<Users />}
              title={q ? "No encontramos a nadie con ese nombre" : "Todavía no hay clientes"}
              body="Creá uno nuevo con el nombre y, si querés, el teléfono."
            />
          )}
        </div>
      )}
    </Sheet>
  );
}
