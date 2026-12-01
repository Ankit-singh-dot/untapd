"use client";

import { useOptimistic, useTransition } from "react";
import { deleteTask, toggleTask } from "@/lib/actions";
import { cn } from "@/lib/utils";

export interface TaskItem { id: string; title: string; why: string | null; area: string; minutes: number | null; done: boolean }

export function TaskList({ tasks, removable }: { tasks: TaskItem[]; removable?: boolean }) {
  const [, start] = useTransition();
  const [list, flip] = useOptimistic(tasks, (all, { id, done }: { id: string; done: boolean }) => all.map((t) => (t.id === id ? { ...t, done } : t)));
  return (
    <ul>
      {list.map((t) => (
        <li key={t.id} className="group flex items-start gap-3.5 border-t border-ink/10 py-3.5 first:border-t-0">
          <input type="checkbox" id={t.id} checked={t.done} onChange={(e) => { const done = e.target.checked; start(async () => { flip({ id: t.id, done }); await toggleTask(t.id, done); }); }} className="mt-1 size-5 shrink-0 accent-brand" />
          <label htmlFor={t.id} className="min-w-0 flex-1 cursor-pointer">
            <span className={cn("block text-[1.0625rem] font-medium leading-snug", t.done && "quiet line-through")}>{t.title}</span>
            {t.why && !t.done && <span className="quiet mt-0.5 block text-[0.9375rem] leading-relaxed">{t.why}</span>}
          </label>
          {t.minutes ? <span className="quiet num shrink-0 text-sm">{t.minutes} min</span> : null}
          {removable && <button type="button" aria-label={`Remove ${t.title}`} className="quiet shrink-0 cursor-pointer text-sm opacity-0 hover:text-ink focus:opacity-100 group-hover:opacity-100" onClick={() => start(async () => { await deleteTask(t.id); })}>Remove</button>}
        </li>
      ))}
    </ul>
  );
}
