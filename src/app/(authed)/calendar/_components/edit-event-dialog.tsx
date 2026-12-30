'use client';

import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  UpdateEventFormValues,
  updateEventSchemaFor,
  eventSchema,
} from '@/lib/validations/events';
import { runAction } from '@/lib/run-action';
import { toast } from 'sonner';
import { DiscordSyncField } from './discord-sync-field';
import { EventTimeHint } from './event-time-hint';
import { Loader2 } from 'lucide-react';
import { updateEventAction } from '@/lib/actions/events/update-event';
import { useEffect, useRef } from 'react';
import { EventTypeSchema } from '@/lib/validations/generated';
import { DateTimePicker } from '@/components/datetime-picker';
import { fromPickerDate, toPickerDate } from '@/lib/utils/argentina-time';
import { SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Sheet } from '@/components/ui/sheet';
import type { Event } from '@generated/prisma/client';

type EditEventSheetProps = {
  event: Event;
  onOpenChange?: (open: boolean) => void;
  open?: boolean;
  /** Discord is configured on the server. */
  discordEnabled?: boolean;
};

export function EditEventSheet({
  event,
  onOpenChange,
  open,
  discordEnabled = false,
}: EditEventSheetProps) {

  // The stored day with the Argentina clock, in the local fields the picker reads.
  const getEventDate = () => {
    const year = event.year || new Date().getFullYear();
    const month = event.month - 1;
    const day = event.day;
    const date = new Date(year, month, day);

    if (event.time) {
      const clock = toPickerDate(event.time);
      date.setHours(clock.getHours());
      date.setMinutes(clock.getMinutes());
    }

    return date;
  };

  // Helper to get default values based on event type
  const getDefaultValues = (): UpdateEventFormValues => {
    const isDateOnlyEvent = ['BIRTHDAY', 'ANNIVERSARY'].includes(event.type);

    if (isDateOnlyEvent) {
      return {
        title: event.title,
        description: event.description || '',
        type: event.type as 'BIRTHDAY' | 'ANNIVERSARY',
        month: event.month,
        day: event.day,
        year: undefined,
        time: undefined,
        discordSync: event.discordSync,
      };
    } else {
      return {
        title: event.title,
        description: event.description || '',
        type: event.type as 'DISCORD' | 'IN_PERSON' | 'OTHER',
        month: event.month,
        day: event.day,
        year: event.year ?? undefined,
        time: event.time ?? undefined,
        discordSync: event.discordSync,
      };
    }
  };

  const form = useForm<UpdateEventFormValues>({
    // Without Discord the control is hidden, so its start time rule must not apply.
    resolver: zodResolver(discordEnabled ? updateEventSchemaFor(event) : eventSchema),
    defaultValues: getDefaultValues(),
  });
  const { isSubmitting, isSubmitted } = form.formState;

  const eventType = useWatch({ control: form.control, name: 'type' });
  const isDateOnlyEvent = ['BIRTHDAY', 'ANNIVERSARY'].includes(eventType);

  // Unset until the member picks, so a switch back restores the stored values.
  const pickedDate = useRef<Date>(undefined);

  useEffect(() => {
    if (!open) {
      return;
    }

    // Reset form with event data when opening
    pickedDate.current = undefined;
    const isDateOnlyEvent = ['BIRTHDAY', 'ANNIVERSARY'].includes(event.type);

    if (isDateOnlyEvent) {
      form.reset({
        title: event.title,
        description: event.description || '',
        type: event.type as 'BIRTHDAY' | 'ANNIVERSARY',
        month: event.month,
        day: event.day,
        year: undefined,
        time: undefined,
        discordSync: event.discordSync,
      });
    } else {
      form.reset({
        title: event.title,
        description: event.description || '',
        type: event.type as 'DISCORD' | 'IN_PERSON' | 'OTHER',
        month: event.month,
        day: event.day,
        year: event.year ?? undefined,
        time: event.time ?? undefined,
        discordSync: event.discordSync,
      });
    }
  }, [open, event, form]);

  const onSubmit = async (data: UpdateEventFormValues) => {
    const result = await runAction(updateEventAction(event.id, data), {
      success: 'Evento actualizado correctamente',
    });
    if (!result) return;
    if (result.discordWarning) toast.warning(result.discordWarning);
    onOpenChange?.(false);
  };

  const setDateFields = (date: Date, dateOnly: boolean) => {
    form.setValue('month', date.getMonth() + 1);
    form.setValue('day', date.getDate());

    if (!dateOnly) {
      form.setValue('year', date.getFullYear());
      // After a submit, so a start time error clears as soon as it is fixed.
      // The picker shows the Argentina wall clock.
      form.setValue('time', fromPickerDate(date), { shouldValidate: isSubmitted });
    } else {
      form.setValue('year', undefined);
      form.setValue('time', undefined);
    }
  };

  const handleDateTimeChange = (date: Date | undefined) => {
    if (!date) return;

    pickedDate.current = date;
    setDateFields(date, isDateOnlyEvent);
  };

  const handleTypeChange = (type: string) => {
    if (['BIRTHDAY', 'ANNIVERSARY'].includes(type)) {
      form.setValue('year', undefined);
      form.setValue('time', undefined);
      return;
    }
    if (!isDateOnlyEvent) return;

    if (pickedDate.current) {
      setDateFields(pickedDate.current, false);
    } else if (['BIRTHDAY', 'ANNIVERSARY'].includes(event.type)) {
      setDateFields(getEventDate(), false);
    } else {
      // As stored: the day can differ from the one the time falls on.
      form.setValue('month', event.month);
      form.setValue('day', event.day);
      form.setValue('year', event.year ?? undefined);
      form.setValue('time', event.time ?? undefined, { shouldValidate: isSubmitted });
    }
  };

  const handleSheetClose = () => {
    onOpenChange?.(false);
  };

  return (
    <Sheet open={open} onOpenChange={handleSheetClose}>
      <SheetContent className="sm:max-w-[540px] border-l border-border bg-zinc-950/95 backdrop-blur-2xl p-0">
        <div className="flex h-full flex-col">
          {/* Premium Header */}
          <SheetHeader className="p-8 border-b border-border/60 space-y-1">
            <p className="text-sm text-zinc-400">
              Agenda
            </p>
            <SheetTitle className="text-xl font-semibold tracking-tight text-white">
              Editar evento
            </SheetTitle>
          </SheetHeader>

          <Form {...form}>
            <form
              onSubmit={form.handleSubmit(onSubmit)}
              className="flex-1 flex flex-col p-8 space-y-8 overflow-y-auto custom-scrollbar"
            >
              {/* Title Section */}
              <FormField
                control={form.control}
                name="title"
                render={({ field }) => (
                  <FormItem className="space-y-1">
                    <FormLabel className="text-sm text-zinc-400">
                      Título del Evento
                    </FormLabel>
                    <FormControl>
                      <Input
                        placeholder="NOMBRA EL EVENTO..."
                        className="h-12 border-none bg-white/5 text-lg font-bold tracking-tight focus-visible:ring-1 focus-visible:ring-yellow-500 placeholder:text-zinc-700"
                        {...field}
                      />
                    </FormControl>
                    <FormMessage className="text-xs text-red-500" />
                  </FormItem>
                )}
              />

              <div className="grid grid-cols-2 gap-4">
                {/* Type Selection */}
                <FormField
                  control={form.control}
                  name="type"
                  render={({ field }) => (
                    <FormItem className="space-y-1">
                      <FormLabel className="text-sm text-zinc-400">
                        Categoría
                      </FormLabel>
                      <Select
                        onValueChange={(type) => {
                          field.onChange(type);
                          handleTypeChange(type);
                        }}
                        defaultValue={field.value}
                      >
                        <FormControl>
                          <SelectTrigger className="bg-white/5 border-none h-11 focus:ring-1 focus:ring-yellow-500 capitalize">
                            <SelectValue placeholder="Selecciona" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent className="bg-zinc-900 border-border text-white">
                          {EventTypeSchema.options.map((type) => (
                            <SelectItem
                              key={type}
                              value={type}
                              className="focus:bg-yellow-500 focus:text-black capitalize"
                            >
                              {type.replace('_', ' ')}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FormMessage className="text-xs text-red-500" />
                    </FormItem>
                  )}
                />

                {/* Date/Time Picker */}
                <FormField
                  control={form.control}
                  name="day"
                  render={() => (
                    <FormItem className="space-y-1">
                      <FormLabel className="text-sm text-zinc-400">
                        Cronograma
                      </FormLabel>
                      <FormControl>
                        <DateTimePicker
                          yearRange={5}
                          onChange={handleDateTimeChange}
                          displayTime={!isDateOnlyEvent}
                          value={getEventDate()}
                          className="bg-white/5 border-none h-11 focus:ring-1 focus:ring-yellow-500"
                        />
                      </FormControl>
                      {!isDateOnlyEvent && <EventTimeHint />}
                      <FormMessage className="text-xs text-red-500" />
                    </FormItem>
                  )}
                />
              </div>

              {discordEnabled && eventType === 'DISCORD' && <DiscordSyncField />}

              {/* Description */}
              <FormField
                control={form.control}
                name="description"
                render={({ field }) => (
                  <FormItem className="space-y-1">
                    <FormLabel className="text-sm text-zinc-400">
                      Detalles Adicionales
                    </FormLabel>
                    <FormControl>
                      <Textarea
                        placeholder="Añade notas o requerimientos..."
                        className="min-h-[120px] bg-white/5 border-none resize-none focus-visible:ring-1 focus-visible:ring-yellow-500 placeholder:text-zinc-700"
                        {...field}
                      />
                    </FormControl>
                    <FormMessage className="text-xs text-red-500" />
                  </FormItem>
                )}
              />

              {/* Action Buttons - Fixed at bottom */}
              <div className="pt-8 mt-auto flex gap-3">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={handleSheetClose}
                  className="flex-1 hover:bg-white/5"
                >
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  disabled={isSubmitting}
                  className="flex-[2] bg-white hover:bg-yellow-500 text-black font-medium"
                >
                  {isSubmitting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    'Guardar Cambios'
                  )}
                </Button>
              </div>
            </form>
          </Form>
        </div>
      </SheetContent>
    </Sheet>
  );
}
