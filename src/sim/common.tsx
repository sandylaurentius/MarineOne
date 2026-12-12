import { createContext, useContext } from 'react';
import type { Customer, User } from '@/data/types';
import { actorOf, type Actor } from '@/api/core';
import { useStore } from '@/store/db';

export const SimUserContext = createContext<User | null>(null);

export function useSimUser(): User {
  const u = useContext(SimUserContext);
  if (!u) throw new Error('No SIM portal session');
  return u;
}

export function useSimActor(): Actor {
  return actorOf(useSimUser(), 'SIM');
}

export function useCustomer(): Customer {
  const u = useSimUser();
  const c = useStore((s) => (u.customerId ? s.db?.customers[u.customerId] : undefined));
  if (!c) throw new Error('Customer account not found');
  return c;
}
