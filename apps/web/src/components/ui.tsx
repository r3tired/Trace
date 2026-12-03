import type {
  ButtonHTMLAttributes,
  HTMLAttributes,
  InputHTMLAttributes,
} from 'react';

type ButtonVariant = 'primary' | 'outline' | 'ghost';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  readonly variant?: ButtonVariant;
}

const buttonVariants: Record<ButtonVariant, string> = {
  primary: 'border border-accent bg-accent text-on-accent hover:bg-accent/90',
  outline:
    'border border-border-strong bg-transparent text-text hover:bg-hover',
  ghost:
    'border border-transparent bg-transparent text-secondary hover:bg-hover',
};

function classNames(...values: Array<string | undefined>): string {
  return values.filter(Boolean).join(' ');
}

export function Button({
  className,
  variant = 'primary',
  ...props
}: ButtonProps): React.JSX.Element {
  return (
    <button
      className={classNames(
        'inline-flex h-9 items-center justify-center gap-2 rounded-control px-3 font-sans text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50',
        buttonVariants[variant],
        className,
      )}
      {...props}
    />
  );
}

type BadgeVariant =
  | 'default'
  | 'accent'
  | 'domain'
  | 'ip'
  | 'nameserver'
  | 'running'
  | 'done'
  | 'queued'
  | 'partial'
  | 'failed';

interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  readonly variant?: BadgeVariant;
}

const badgeVariants: Record<BadgeVariant, string> = {
  default: 'border-border-strong bg-raised text-secondary',
  accent: 'border-accent/35 bg-accent/10 text-accent',
  domain: 'border-domain/35 bg-domain/10 text-domain',
  ip: 'border-ip/35 bg-ip/10 text-ip',
  nameserver: 'border-nameserver/35 bg-nameserver/10 text-nameserver',
  running: 'border-running/35 bg-running/10 text-running',
  done: 'border-done/35 bg-done/10 text-done',
  queued: 'border-queued/50 bg-queued/10 text-secondary',
  partial: 'border-running/35 bg-running/10 text-running',
  failed: 'border-failed/35 bg-failed/10 text-failed',
};

export function Badge({
  className,
  variant = 'default',
  ...props
}: BadgeProps): React.JSX.Element {
  return (
    <span
      className={classNames(
        'inline-flex h-6 items-center gap-1.5 rounded-chip border px-2 font-sans text-xs font-medium',
        badgeVariants[variant],
        className,
      )}
      {...props}
    />
  );
}

type CardProps = HTMLAttributes<HTMLElement>;

export function Card({ className, ...props }: CardProps): React.JSX.Element {
  return (
    <section
      className={classNames(
        'rounded-card border border-border bg-panel',
        className,
      )}
      {...props}
    />
  );
}

type InputProps = InputHTMLAttributes<HTMLInputElement>;

export function Input({ className, ...props }: InputProps): React.JSX.Element {
  return (
    <input
      className={classNames(
        'h-9 min-w-0 rounded-control border border-border-strong bg-background px-2 font-mono text-sm text-text placeholder:text-muted focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent',
        className,
      )}
      {...props}
    />
  );
}
