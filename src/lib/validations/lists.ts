import * as z from 'zod';
import { ListSchema } from './generated';

const imdbIdSchema = z
  .string()
  .regex(/^tt\d{7,8}$/, {
    error: 'El ID de IMDB debe tener el formato correcto (ej: tt1234567)',
  });

const baseListFields = ListSchema.pick({
  name: true,
  description: true,
  imgUrl: true,
  tags: true,
}).extend({
  name: z.string().min(1, { error: 'El nombre es requerido' }),
  description: z
    .string()
    .min(1, { error: 'La descripción es requerida' })
    .max(2500, { error: 'La descripción puede tener hasta 2500 caracteres' }),
  imgUrl: z.url({ error: 'Ingresa una URL válida para la imagen' }),
  tags: z.string().min(1, { error: 'Los tags son requeridos' }),
  ownerId: z.string().min(1, { error: 'Elegí quién es el dueño de la lista' }),
});

/** Open list: members add the movies. Letterboxd URL and example movie are optional. */
const openListSchema = baseListFields.extend({
  mode: z.literal('open'),
  letterboxdUrl: z.union([
    z.literal(''),
    z.url({ error: 'Ingresa una URL válida de Letterboxd' }),
  ]),
  exampleMovieId: z.union([z.literal(''), imdbIdSchema]).optional(),
});

/** Complete list: today's flow, a batch of IMDb ids published right away. */
const completeListSchema = baseListFields.extend({
  mode: z.literal('complete'),
  letterboxdUrl: z.url({ error: 'Ingresa una URL válida de Letterboxd' }),
  movies: z
    .string()
    .min(1, { error: 'Los IDs de IMDB son requeridos' })
    .refine(
      (value) => {
        const ids = value.split(',').map((id) => id.trim());
        return ids.every((id) => /^tt\d{7,8}$/.test(id));
      },
      {
        error:
          'Los IDs de IMDB deben tener el formato correcto (ej: tt1234567)',
      }
    ),
});

export const createListFormSchema = z.discriminatedUnion('mode', [
  openListSchema,
  completeListSchema,
]);

export type CreateListFormValues = z.infer<typeof createListFormSchema>;
export type CreateOpenListValues = z.infer<typeof openListSchema>;
export type CreateCompleteListValues = z.infer<typeof completeListSchema>;

export const listIdInputSchema = z.object({
  listId: z.number().int().positive(),
});

export const listMovieInputSchema = z.object({
  listId: z.number().int().positive(),
  movieId: z.number().int().positive(),
});

export type ListIdInput = z.infer<typeof listIdInputSchema>;
export type ListMovieInput = z.infer<typeof listMovieInputSchema>;
