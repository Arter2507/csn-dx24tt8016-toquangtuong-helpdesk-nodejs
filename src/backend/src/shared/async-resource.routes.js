import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../middlewares/validate.js';
import { archiveRoute } from './archive.js';
import { AppError } from './errors.js';
import { idSchema, listSchema } from '../modules/categories/category.validator.js';

export function asyncResourceRoutes({
  repository,
  input,
  updateInput,
  searchable,
  filters,
  archive = false,
  queryFields = {},
  receive = (req, res, next) => next(),
  prepareCreate = (body) => body,
  authorize = {},
  listOnly = false,
}) {
  const router = Router();
  router.use((req, res, next) => {
    res.locals.monitorResourceMount = req.baseUrl;
    next();
  });
  const querySchema = listSchema
    .extend({
      sortBy: z.enum(['id', ...searchable]).default('id'),
      filter: z.enum(filters.values).optional(),
    })
    .omit({ isActive: true })
    .extend(queryFields);

  if (archive) archiveRoute(router, (ids, account) => repository.archive(ids, account));

  router.get('/', ...(authorize.list ? [authorize.list] : []), validate(querySchema, 'query'), async (req, res, next) => {
    try {
      const query = req.validated.query;
      const { items, total } = await repository.list({
        ...query,
        filter: query.filter,
      }, req.account);
      res.json({
        success: true,
        data: items,
        meta: {
          page: query.page,
          pageSize: query.pageSize,
          totalItems: total,
          totalPages: Math.ceil(total / query.pageSize),
        },
      });
    } catch (error) {
      next(error);
    }
  });

  if (listOnly) return router;

  router.get('/:id', ...(authorize.view ? [authorize.view] : []), validate(idSchema, 'params'), async (req, res, next) => {
    try {
      const data = await repository.find(req.validated.params.id, req.account);
      if (!data) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy dữ liệu');
      res.json({ success: true, data, meta: null });
    } catch (error) {
      next(error);
    }
  });

  router.post('/', ...(authorize.create ? [authorize.create] : []), receive, (req, res, next) => {
    req.body = prepareCreate(req.body, req.account);
    next();
  }, validate(input, 'body'), async (req, res, next) => {
    try {
      const data = await repository.create(req.validated.body, req.files, req.account);
      res.location(req.baseUrl + '/' + data.id).status(201).json({ success: true, data, meta: null });
    } catch (error) {
      next(error);
    }
  });

  if (updateInput) router.patch('/:id', ...(authorize.edit ? [authorize.edit] : []), validate(idSchema, 'params'), receive, validate(updateInput, 'body'), async (req, res, next) => {
    try {
      const data = await repository.update(req.validated.params.id, req.validated.body, req.files, req.account);
      if (!data) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy dữ liệu');
      res.json({ success: true, data, meta: null });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
