import { useI18n } from '@/i18n';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Button } from '@/components/ui/button';

export type Start = (afterClose?: () => void, sessionId?: string) => void;
export function useLabel() {
  const { locale } = useI18n();
  return (zh: string, en: string) => locale === 'zh-CN' ? zh : en;
}

export function Choice({ label, value, options, change }: {
  label: string; value: string; options: [string, string][]; change: (value: string) => void;
}) {
  return <div className="flex items-center gap-3">
    <span className="w-24 shrink-0 text-xs text-muted-foreground">{label}</span>
    <Select value={value} onValueChange={change}>
      <SelectTrigger aria-label={label} className="min-w-0 flex-1"><SelectValue /></SelectTrigger>
      <SelectContent>{options.map(([id, text]) => <SelectItem key={id} value={id}>{text}</SelectItem>)}</SelectContent>
    </Select>
  </div>;
}

export function Confirm({ message, confirm, cancel, danger = false }: {
  message: string; confirm: () => void; cancel: () => void; danger?: boolean;
}) {
  const l = useLabel();
  return <div className="space-y-3 rounded-md border border-warning/50 bg-muted/20 p-3" role="alert">
    <p className="break-words">{message}</p>
    <div className="flex justify-end gap-2">
      <Button size="sm" variant="outline" onClick={cancel}>{l('取消', 'Cancel')}</Button>
      <Button size="sm" variant={danger ? 'destructive' : 'default'} onClick={confirm}>{l('确认', 'Confirm')}</Button>
    </div>
  </div>;
}
