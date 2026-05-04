import React from 'react';
import { cn } from '@/lib/utils';
import { Label } from '@/components/ui/label';
import type { InputProps } from '@/components/ui/input';

type InputGroupProps = {
  id?: string;
  label: React.ReactNode;
  required?: boolean;
  optional?: boolean;
  helper?: React.ReactNode;
  error?: React.ReactNode;
  hint?: React.ReactNode;
  size?: 'sm' | 'md';
  children: React.ReactElement<InputProps>;
  className?: string;
};

export function InputGroup({
  id, label, required, optional, helper, error, hint, size, children, className,
}: InputGroupProps) {
  const uid = React.useId();
  const fieldId = id ?? uid;
  const helpId = `${fieldId}-help`;
  const hasError = Boolean(error);

  const child = React.cloneElement(children, {
    id: fieldId,
    ...(size && { size }),
    invalid: hasError || children.props.invalid,
    ...(helper || error
      ? { 'aria-describedby': helpId }
      : {}),
  } as Partial<InputProps>);

  return (
    <div className={cn('flex flex-col gap-1', className)}>
      <div className="flex items-center justify-between">
        <Label htmlFor={fieldId} required={required} optional={optional}>
          {label}
        </Label>
        {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
      </div>
      {child}
      {(helper || error) && (
        <p
          id={helpId}
          className={cn(
            'text-xs',
            hasError ? 'font-medium text-destructive-900' : 'text-muted-foreground',
          )}
        >
          {hasError ? error : helper}
        </p>
      )}
    </div>
  );
}
