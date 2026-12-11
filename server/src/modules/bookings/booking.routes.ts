import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middleware/auth.middleware.js';
import {
  requirePermission,
  resolveClientScope
} from '../../middleware/rbac.middleware.js';
import { validateBody } from '../../middleware/validate.middleware.js';
import { PERMISSIONS, ROLES } from '../../config/constants.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { buildPaginationMeta, parsePagination } from '../../utils/pagination.js';
import { bookingService } from './booking.service.js';

const router = Router();
router.use(authenticate);

const createBookingSchema = z
  .object({
    clientId: z.string().optional(),
    bookingType: z.enum(['GENERAL', 'HOTEL', 'FLIGHT', 'OTHER']).default('GENERAL'),
    remarks: z.string().trim().max(500).optional(),
    serviceDetails: z.record(z.unknown()).default({}),
    supplierDetails: z
      .object({
        supplierName: z.string().optional(),
        supplierRef: z.string().optional(),
        contact: z.string().optional()
      })
      .optional(),
    bookingAmountMinor: z.number().int().positive(),
    clientChargeMinor: z.number().int().positive().optional(),
    supplierCostMinor: z.number().int().min(0).optional()
  })
  .superRefine((data, ctx) => {
    const resolved =
      data.remarks?.trim() ||
      (typeof data.serviceDetails?.remarks === 'string'
        ? data.serviceDetails.remarks.trim()
        : '');
    if (data.bookingType === 'GENERAL' && resolved.length < 3) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['remarks'],
        message: 'Remarks are mandatory (minimum 3 characters) when using funds'
      });
    }
  });

const reviewBookingSchema = z.object({
  clientChargeMinor: z.number().int().positive().optional(),
  supplierCostMinor: z.number().int().min(0).optional(),
  supplierDetails: z
    .object({
      supplierName: z.string().optional(),
      supplierRef: z.string().optional(),
      contact: z.string().optional()
    })
    .optional(),
  note: z.string().trim().max(300).optional()
});

const confirmBookingSchema = z.object({
  supplierCostMinor: z.number().int().min(0).optional(),
  supplierDetails: z
    .object({
      supplierName: z.string().optional(),
      supplierRef: z.string().optional(),
      contact: z.string().optional()
    })
    .optional(),
  note: z.string().trim().max(300).optional()
});

const reasonSchema = z.object({
  reason: z.string().trim().min(3).max(300)
});

router.get(
  '/',
  asyncHandler(async (req, res, next) => {
    const pag = parsePagination(req.query as Record<string, unknown>);
    if (req.user!.role === ROLES.CLIENT) {
      const clientId = resolveClientScope(req);
      const result = await bookingService.listBookings({
        clientId,
        bookingType: req.query.bookingType as string | undefined,
        bookingStatus: req.query.bookingStatus as string | undefined,
        paymentStatus: req.query.paymentStatus as string | undefined,
        search: req.query.search as string | undefined,
        ...pag
      });
      res.json({
        success: true,
        data: result.items,
        meta: buildPaginationMeta(result.total, pag.page, pag.limit)
      });
      return;
    }

    requirePermission(PERMISSIONS.BOOKINGS_READ)(req, res, async (err) => {
      if (err) {
        next(err);
        return;
      }
      const result = await bookingService.listBookings({
        clientId: req.query.clientId as string | undefined,
        bookingType: req.query.bookingType as string | undefined,
        bookingStatus: req.query.bookingStatus as string | undefined,
        paymentStatus: req.query.paymentStatus as string | undefined,
        search: req.query.search as string | undefined,
        ...pag
      });
      res.json({
        success: true,
        data: result.items,
        meta: buildPaginationMeta(result.total, pag.page, pag.limit)
      });
    });
  })
);

router.post(
  '/',
  validateBody(createBookingSchema),
  asyncHandler(async (req, res, next) => {
    if (req.user!.role === ROLES.CLIENT) {
      const clientId = resolveClientScope(req, req.body.clientId);
      // Client cannot tamper with clientChargeMinor or supplierCostMinor
      const booking = await bookingService.createBooking(
        {
          ...req.body,
          clientId,
          clientChargeMinor: req.body.bookingAmountMinor,
          supplierCostMinor: 0
        },
        { id: req.user!.id, role: req.user!.role }
      );
      res.status(201).json({ success: true, data: booking });
      return;
    }

    requirePermission(PERMISSIONS.BOOKINGS_READ)(req, res, async (err) => {
      if (err) {
        next(err);
        return;
      }
      const clientId = resolveClientScope(req, req.body.clientId);
      const booking = await bookingService.createBooking(
        { ...req.body, clientId },
        { id: req.user!.id, role: req.user!.role }
      );
      res.status(201).json({ success: true, data: booking });
    });
  })
);

router.get(
  '/:id',
  asyncHandler(async (req, res, next) => {
    if (req.user!.role === ROLES.CLIENT) {
      const clientId = resolveClientScope(req);
      const booking = await bookingService.getBookingById(String(req.params.id), clientId);
      res.json({ success: true, data: booking });
      return;
    }
    requirePermission(PERMISSIONS.BOOKINGS_READ)(req, res, async (err) => {
      if (err) {
        next(err);
        return;
      }
      const booking = await bookingService.getBookingById(String(req.params.id));
      res.json({ success: true, data: booking });
    });
  })
);

router.post(
  '/:id/review',
  requirePermission(PERMISSIONS.BOOKINGS_APPROVE),
  validateBody(reviewBookingSchema),
  asyncHandler(async (req, res) => {
    const booking = await bookingService.reviewBooking(String(req.params.id), req.body, {
      id: req.user!.id,
      role: req.user!.role
    });
    res.json({ success: true, data: booking });
  })
);

const approveBookingSchema = z.object({
  note: z.string().trim().max(300).optional(),
  companyAccountId: z.string().min(1).optional(),
  paymentMethod: z.enum(['NEFT', 'RTGS', 'IMPS', 'UPI', 'CARD', 'BANK_TRANSFER', 'CASH']).optional(),
  supplierReference: z.string().trim().max(100).optional(),
  supplierCostMinor: z.number().int().min(0).optional()
});

router.post(
  '/:id/approve',
  requirePermission(PERMISSIONS.BOOKINGS_APPROVE),
  validateBody(approveBookingSchema),
  asyncHandler(async (req, res) => {
    const result = await bookingService.approveBooking(
      String(req.params.id),
      req.body,
      { id: req.user!.id, role: req.user!.role }
    );
    res.json({ success: true, data: result });
  })
);

router.post(
  '/:id/confirm',
  requirePermission(PERMISSIONS.BOOKINGS_APPROVE),
  validateBody(confirmBookingSchema),
  asyncHandler(async (req, res) => {
    const result = await bookingService.confirmBooking(String(req.params.id), req.body, {
      id: req.user!.id,
      role: req.user!.role
    });
    res.json({ success: true, data: result });
  })
);

router.post(
  '/:id/complete',
  requirePermission(PERMISSIONS.BOOKINGS_APPROVE),
  asyncHandler(async (req, res) => {
    const booking = await bookingService.completeBooking(String(req.params.id), {
      id: req.user!.id,
      role: req.user!.role
    });
    res.json({ success: true, data: booking });
  })
);

router.post(
  '/:id/reject',
  requirePermission(PERMISSIONS.BOOKINGS_APPROVE),
  validateBody(reasonSchema),
  asyncHandler(async (req, res) => {
    const booking = await bookingService.rejectBooking(
      String(req.params.id),
      req.body.reason,
      { id: req.user!.id, role: req.user!.role }
    );
    res.json({ success: true, data: booking });
  })
);

router.post(
  '/:id/cancel',
  validateBody(reasonSchema),
  asyncHandler(async (req, res, next) => {
    if (req.user!.role === ROLES.CLIENT) {
      const clientId = resolveClientScope(req);
      await bookingService.getBookingById(String(req.params.id), clientId);
      const result = await bookingService.cancelBooking(
        String(req.params.id),
        req.body.reason,
        { id: req.user!.id, role: req.user!.role }
      );
      res.json({ success: true, data: result });
      return;
    }
    requirePermission(PERMISSIONS.BOOKINGS_APPROVE)(req, res, async (err) => {
      if (err) {
        next(err);
        return;
      }
      const result = await bookingService.cancelBooking(
        String(req.params.id),
        req.body.reason,
        { id: req.user!.id, role: req.user!.role }
      );
      res.json({ success: true, data: result });
    });
  })
);

export default router;
