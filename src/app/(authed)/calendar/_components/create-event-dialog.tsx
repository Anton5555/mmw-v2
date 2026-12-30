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
  CreateEventFormValues,
  createEventSchema,
} from '@/lib/validations/events';
import { runAction } from '@/lib/run-action';
import { toast } from 'sonner';
import { DiscordSyncField } from './discord-sync-field';
import { EventTimeHint } from './event-time-hint';
import { Loader2 } from 'lucide-react';
import { createEventAction } from '@/lib/actions/events/create-event';
import { useEffect, useRef } from 'react';
import { EventTypeSchema } from '@/lib/validations/generated';
import { DateTimePicker } from '@/components/datetime-picker';
import { fromPickerDate } from '@/lib/utils/argentina-time';
import { SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Sheet } from '@/components/ui/sheet';

type CreateEventSheetProps = {
  selectedDate?: Date;
  onOpenChange?: (open: boolean) => void;
  open?: boolean;
  /** Discord is configured on the server. */
  discordEnabled?: boolean;
};

export function CreateEventSheet({
  selectedDate,
  onOpenChange,
  open,
  discordEnabled = false,
}: CreateEventSheetProps) {

  const form = useForm<CreateEventFormValues>({
    resolver: zodResolver(createEventSchema),
    defaultValues: {
      title: '',
      description: '',
      type: 'OTHER',
      // oxlint-disable-next-line react/purity -- pre-existing, found when switching to oxlint (ESLint missed it); fix in a follow-up
      month: selectedDate?.getMonth() ?? new Date().getMonth() + 1,
      // oxlint-disable-next-line react/purity -- pre-existing, found when switching to oxlint (ESLint missed it); fix in a follow-up
      day: selectedDate?.getDate() ?? new Date().getDate(),
      time: selectedDate && fromPickerDate(selectedDate),
      discordSync: discordEnabled,
    },
  });
  const { isSubmitting, isSubmitted } = form.formState;

  const eventType = useWatch({ control: form.control, name: 'type' });
  const isDateOnlyEvent = ['BIRTHDAY', 'ANNIVERSARY'].includes(eventType);

  // What a switch back from a date-only type restores.
  const lastDate = useRef(selectedDate);

  useEffect(() => {
    lastDate.current = selectedDate;

    if (!open) {
      form.reset();
      return;
    }

    if (selectedDate) {
      form.setValue('month', selectedDate.getMonth() + 1);
      form.setValue('day', selectedDate.getDate());

      // Read, not watched: a type change must not bring selectedDate back.
      if (!['BIRTHDAY', 'ANNIVERSARY'].includes(form.getValues('type'))) {
        form.setValue('year', selectedDate.getFullYear());
        form.setValue('time', fromPickerDate(selectedDate));
      } else {
        form.setValue('year', undefined);
        form.setValue('time', undefined);
      }
    }
  }, [selectedDate, form, open]);

  const onSubmit = async (data: CreateEventFormValues) => {
    const result = await runAction(createEventAction(data), {
      success: 'Evento creado correctamente',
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

    lastDate.current = date;
    setDateFields(date, isDateOnlyEvent);
  };

  const handleTypeChange = (type: string) => {
    if (['BIRTHDAY', 'ANNIVERSARY'].includes(type)) {
      form.setValue('year', undefined);
      form.setValue('time', undefined);
    } else if (isDateOnlyEvent && lastDate.current) {
      setDateFields(lastDate.current, false);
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
              Nuevo evento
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
                          value={selectedDate}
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
                    'Confirmar Evento'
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
