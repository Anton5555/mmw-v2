'use client';

import { useFormContext } from 'react-hook-form';
import { Checkbox } from '@/components/ui/checkbox';
import {
  FormControl,
  FormField,
  FormItem,
  FormLabel,
} from '@/components/ui/form';

/** The "Crear en Discord" control of the event sheets, with the start time error. */
export function DiscordSyncField() {
  const {
    control,
    trigger,
    formState: { isSubmitted },
  } = useFormContext();

  return (
    <div className="space-y-2">
      <FormField
        control={control}
        name="discordSync"
        render={({ field }) => (
          <FormItem className="flex items-center gap-3 space-y-0">
            <FormControl>
              <Checkbox
                checked={field.value ?? false}
                onCheckedChange={(checked) => {
                  field.onChange(checked === true);
                  // The error sits on `time`, which this control decides.
                  if (isSubmitted) void trigger('time');
                }}
              />
            </FormControl>
            <FormLabel className="text-sm text-zinc-300">Crear en Discord</FormLabel>
          </FormItem>
        )}
      />
      <FormField
        control={control}
        name="time"
        // Not FormMessage: with nothing from the field in this JSX, React Compiler
        // caches it and a fixed error stays on screen.
        render={({ fieldState }) => (
          <>
            {fieldState.error && (
              <p role="alert" className="text-xs font-medium text-red-500">
                {fieldState.error.message}
              </p>
            )}
          </>
        )}
      />
    </div>
  );
}
