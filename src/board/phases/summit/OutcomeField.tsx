import { useLayoutEffect, useRef, type ComponentProps } from 'react';
import { LIMITS } from '../../../retro/rules';

/** One outcome's words: a box that grows with them. Enter sends and never breaks the line, since an outcome is one line. */
export function OutcomeField({ value, onChange, onEnter, focusOnMount = false, ...rest }: {
  value: string;
  onChange: (text: string) => void;
  onEnter: () => void;
  focusOnMount?: boolean;
} & Omit<ComponentProps<'textarea'>, 'value' | 'onChange'>) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const grow = () => {
      el.style.height = 'auto';
      // The border is outside scrollHeight.
      if (el.scrollHeight > 0) el.style.height = `${el.scrollHeight + el.offsetHeight - el.clientHeight}px`;
    };
    grow();
    let width = el.clientWidth;
    const watch = new ResizeObserver(() => {
      if (el.clientWidth === width) return;
      width = el.clientWidth;
      grow();
    });
    watch.observe(el);
    return () => watch.disconnect();
  }, [value]);
  useLayoutEffect(() => {
    if (focusOnMount) ref.current?.focus({ preventScroll: true });
  }, [focusOnMount]);
  return (
    <textarea
      {...rest}
      ref={ref}
      rows={1}
      maxLength={LIMITS.longText}
      value={value}
      onChange={(e) => onChange(e.target.value.replace(/\s*\n\s*/g, ' '))}
      onKeyDown={(e) => {
        if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
        e.preventDefault();
        onEnter();
      }}
    />
  );
}
