import { Router, type Response, type Router as RouterType } from 'express';
import multer from 'multer';
import { asyncHandler } from '../../utils/async-handler.js';
import { sendSuccess, sendCreated, sendNoContent } from '../../utils/response.js';
import { authorize } from '../../middleware/authorize.js';
import { AppError } from '../../middleware/error-handler.js';
import { parsePagination, buildPaginationMeta } from '../../utils/pagination.js';
import {
  bulkCreateHandoverFormSchema,
  createHandoverFormSchema,
  downloadHandoverFormsSchema,
  issueHandoverFormsSchema,
  updateHandoverFormSchema,
  cancelHandoverFormSchema,
  listHandoverFormQuerySchema,
} from './schema.js';
import * as handoverService from './service.js';

const router: RouterType = Router();

const SCAN_SIZE_LIMIT = 10 * 1024 * 1024;

// Memory storage so the service can verify the PDF magic bytes before
// anything is written — a rejected upload leaves no file behind.
const scanUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: SCAN_SIZE_LIMIT, files: 1 },
  fileFilter(_req, file, cb) {
    if (file.mimetype !== 'application/pdf') {
      cb(new AppError(400, 'INVALID_FILE_TYPE', 'Signed scan must be a PDF file'));
      return;
    }
    cb(null, true);
  },
});

/**
 * `filename` is limited to ASCII; `filename*` carries the real name for
 * employees whose name has other characters.
 */
function sendFile(res: Response, file: handoverService.HandoverFile): void {
  const ascii = file.fileName.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  const encoded = encodeURIComponent(file.fileName).replace(/['()*]/g, (c) =>
    `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  res.setHeader('Content-Type', file.contentType);
  res.setHeader('Content-Disposition', `inline; filename="${ascii}"; filename*=UTF-8''${encoded}`);
  res.setHeader('Content-Length', String(file.buffer.length));
  res.send(file.buffer);
}

// GET /api/handover-forms — paginated list
router.get(
  '/',
  authorize('handover-forms:read'),
  asyncHandler(async (req, res) => {
    const query = listHandoverFormQuerySchema.parse(req.query);
    const { skip, take, page, limit } = parsePagination(query);

    const { data, total } = await handoverService.listHandoverForms(
      handoverService.buildListFilters(query),
      skip,
      take,
    );

    sendSuccess(res, data, 200, buildPaginationMeta(page, limit, total));
  }),
);

// POST /api/handover-forms — create a DRAFT and allocate its letter number
router.post(
  '/',
  authorize('handover-forms:create'),
  asyncHandler(async (req, res) => {
    const input = createHandoverFormSchema.parse(req.body);
    const form = await handoverService.createHandoverForm(input, req.user!.id);
    sendCreated(res, form);
  }),
);

// GET /api/handover-forms/candidates — employees, their assets, and which need a letter
router.get(
  '/candidates',
  authorize('handover-forms:create'),
  asyncHandler(async (_req, res) => {
    sendSuccess(res, await handoverService.listCandidates());
  }),
);

// GET /api/handover-forms/signatories — who signs for the company by default
router.get(
  '/signatories',
  authorize('handover-forms:read'),
  asyncHandler(async (_req, res) => {
    sendSuccess(res, await handoverService.getSignatoryDefaults());
  }),
);

// POST /api/handover-forms/bulk — one draft per employee, all or nothing
router.post(
  '/bulk',
  authorize('handover-forms:create'),
  asyncHandler(async (req, res) => {
    const input = bulkCreateHandoverFormSchema.parse(req.body);
    sendCreated(res, await handoverService.bulkCreateHandoverForms(input, req.user!.id));
  }),
);

// POST /api/handover-forms/issue — make one or more drafts final, all or nothing
router.post(
  '/issue',
  authorize('handover-forms:update'),
  asyncHandler(async (req, res) => {
    const { ids } = issueHandoverFormsSchema.parse(req.body);
    sendSuccess(res, await handoverService.issueHandoverForms(ids, req.user!.id));
  }),
);

// POST /api/handover-forms/download — many letters in one PDF or ZIP
router.post(
  '/download',
  authorize('handover-forms:read'),
  asyncHandler(async (req, res) => {
    const { ids, format } = downloadHandoverFormsSchema.parse(req.body);
    sendFile(res, await handoverService.downloadHandoverForms(ids, format));
  }),
);

// GET /api/handover-forms/:id
router.get(
  '/:id',
  authorize('handover-forms:read'),
  asyncHandler(async (req, res) => {
    const form = await handoverService.getHandoverForm(req.params['id'] as string);
    sendSuccess(res, form);
  }),
);

// PUT /api/handover-forms/:id — full replace, DRAFT only
router.put(
  '/:id',
  authorize('handover-forms:update'),
  asyncHandler(async (req, res) => {
    const input = updateHandoverFormSchema.parse(req.body);
    const form = await handoverService.updateHandoverForm(
      req.params['id'] as string,
      input,
      req.user!.id,
    );
    sendSuccess(res, form);
  }),
);

// DELETE /api/handover-forms/:id — soft delete, DRAFT only
router.delete(
  '/:id',
  authorize('handover-forms:update'),
  asyncHandler(async (req, res) => {
    await handoverService.deleteHandoverForm(req.params['id'] as string, req.user!.id);
    sendNoContent(res);
  }),
);

// POST /api/handover-forms/:id/cancel — the escape hatch for issued forms
router.post(
  '/:id/cancel',
  authorize('handover-forms:update'),
  asyncHandler(async (req, res) => {
    const { reason } = cancelHandoverFormSchema.parse(req.body);
    const form = await handoverService.cancelHandoverForm(
      req.params['id'] as string,
      reason,
      req.user!.id,
    );
    sendSuccess(res, form);
  }),
);

// GET /api/handover-forms/:id/pdf — renders inline; the letter's status stays as it is
router.get(
  '/:id/pdf',
  authorize('handover-forms:read'),
  asyncHandler(async (req, res) => {
    sendFile(res, await handoverService.generateHandoverFormPdf(req.params['id'] as string));
  }),
);

// POST /api/handover-forms/:id/scan — multipart, field name "file"
router.post(
  '/:id/scan',
  authorize('handover-forms:update'),
  scanUpload.single('file'),
  asyncHandler(async (req, res) => {
    if (!req.file) {
      throw new AppError(400, 'FILE_REQUIRED', 'A scanned PDF is required (field name: "file")');
    }
    const form = await handoverService.attachSignedScan(
      req.params['id'] as string,
      { buffer: req.file.buffer, originalname: req.file.originalname },
      req.user!.id,
    );
    sendSuccess(res, form);
  }),
);

// GET /api/handover-forms/:id/scan — authenticated download of the signed scan.
// Deliberately NOT served from /uploads: the file carries real signatures and
// employee details, so every read passes through authenticate + authorize.
router.get(
  '/:id/scan',
  authorize('handover-forms:read'),
  asyncHandler(async (req, res) => {
    const { absolutePath, fileName } = await handoverService.getSignedScan(
      req.params['id'] as string,
    );

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${fileName}"`);
    res.sendFile(absolutePath);
  }),
);

// DELETE /api/handover-forms/:id/scan — undo a mis-upload
router.delete(
  '/:id/scan',
  authorize('handover-forms:update'),
  asyncHandler(async (req, res) => {
    const form = await handoverService.deleteSignedScan(
      req.params['id'] as string,
      req.user!.id,
    );
    sendSuccess(res, form);
  }),
);

export { router as handoverFormRouter };
