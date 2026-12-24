'use client';

import { useFormContext } from 'react-hook-form';
import { Checkbox } from '@/components/ui/checkbox';
import {
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';

/** The "Crear en Discord" control of the event sheets, with the start time error. */
export function DiscordSyncField() {
  const { control } = useFormContext();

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
                onCheckedChange={(checked) => field.onChange(checked === true)}
              />
            </FormControl>
            <FormLabel className="text-sm text-zinc-300">Crear en Discord</FormLabel>
          </FormItem>
        )}
      />
      <FormField
        control={control}
        name="time"
        render={() => (
          <FormItem>
            <FormMessage className="text-xs text-red-500" />
          </FormItem>
        )}
      />
    </div>
  );
}
