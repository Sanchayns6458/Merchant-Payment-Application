import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import type { DataSource } from 'typeorm';
import { ConstantMessageService } from '../src/utils/ConstantMessage.service.js';
import type { RecordingApplicationJobs } from './support/FakeApplicationJobs.module.js';
import { createTestApp } from './support/testApp.js';
import { resetTestDatabase } from './support/testDatabase.js';

const { merchantApplications: messages } = ConstantMessageService.messages;
const BASE = '/api/v1/merchant-applications';

const validBody = {
  businessName: 'Blue Fern Cafe',
  legalBusinessName: 'Blue Fern Cafe Pty Ltd',
  businessType: 'PRIVATE_COMPANY',
  ownerName: 'Olive Owner',
  ownerEmail: 'owner@example.test',
  ownerPhone: '+1 555 0114',
  currency: 'USD',
  monthlyVolumeMinor: 2_500_000,
  averageTicketMinor: 1_250,
};

describe('Merchant applications (e2e, real database)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let signIn: Awaited<ReturnType<typeof createTestApp>>['signIn'];
  let jobs: RecordingApplicationJobs;
  let sales: { id: string; token: string };
  let otherSales: { id: string; token: string };
  let reviewer: { id: string; token: string };
  let admin: { id: string; token: string };

  const as = (token: string) => ({
    get: (url: string) =>
      request(app.getHttpServer())
        .get(url)
        .set('Authorization', `Bearer ${token}`),
    post: (url: string) =>
      request(app.getHttpServer())
        .post(url)
        .set('Authorization', `Bearer ${token}`),
    patch: (url: string) =>
      request(app.getHttpServer())
        .patch(url)
        .set('Authorization', `Bearer ${token}`),
    put: (url: string) =>
      request(app.getHttpServer())
        .put(url)
        .set('Authorization', `Bearer ${token}`),
    delete: (url: string) =>
      request(app.getHttpServer())
        .delete(url)
        .set('Authorization', `Bearer ${token}`),
  });

  const createAs = async (token: string, body: object = {}) => {
    const res = await as(token)
      .post(BASE)
      .send({ ...validBody, ...body })
      .expect(201);
    return res.body.data.id as string;
  };

  const setColumns = (id: string, columns: Record<string, unknown>) =>
    dataSource.query(
      `UPDATE "merchant_applications" SET ${Object.keys(columns)
        .map((column, i) => `"${column}" = $${i + 2}`)
        .join(', ')} WHERE "id" = $1`,
      [id, ...Object.values(columns)],
    );

  const auditFor = (id: string) =>
    dataSource.query<{ action: string; actor_id: string; metadata: any }[]>(
      `SELECT "action", "actor_id", "metadata" FROM "audit_logs"
       WHERE "auditable_type" = 'merchant_application' AND "auditable_id" = $1
       ORDER BY "created_at"`,
      [id],
    );

  const roleWith = async (name: string, permissions: string[]) => {
    await as(admin.token)
      .post('/api/v1/roles')
      .send({ name, permissions })
      .expect(201);
  };

  // inserts straight into the table, for tests that only care about the database rules
  const insertApplication = async (overrides: Record<string, unknown> = {}) => {
    const row = {
      business_name: 'Blue Fern Cafe',
      legal_business_name: 'Blue Fern Cafe Pty Ltd',
      business_type: 'PRIVATE_COMPANY',
      owner_name: 'Olive Owner',
      owner_email: 'owner@example.test',
      owner_phone: '+1 555 0114',
      currency: 'USD',
      monthly_volume_minor: 2_500_000,
      average_ticket_minor: 1_250,
      created_by_id: sales.id,
      ...overrides,
    };
    const columns = Object.keys(row);
    const [{ id }] = await dataSource.query<{ id: string }[]>(
      `INSERT INTO "merchant_applications" (${columns.map((c) => `"${c}"`).join(', ')})
       VALUES (${columns.map((_, i) => `$${i + 1}`).join(', ')})
       RETURNING "id"`,
      Object.values(row),
    );
    return id;
  };

  beforeAll(async () => {
    await resetTestDatabase();
    ({ app, dataSource, signIn, jobs } = await createTestApp());
    sales = await signIn('sales@test.test', 'SALES');
    otherSales = await signIn('other-sales@test.test', 'SALES');
    reviewer = await signIn('reviewer@test.test', 'REVIEWER');
    admin = await signIn('admin@test.test', 'ADMIN');
  });

  afterAll(async () => {
    await app.close();
  });

  describe('create, edit and delete', () => {
    it('creates a draft owned by the SALES user', async () => {
      const res = await as(sales.token).post(BASE).send(validBody).expect(201);

      expect(res.body.message).toBe(messages.created);
      expect(res.body.data).toMatchObject({
        ...validBody,
        status: 'DRAFT',
        riskStatus: 'NOT_STARTED',
        submissionNumber: 0,
        createdById: sales.id,
        assignedReviewerId: null,
      });
    });

    it('rejects a body with a bad currency or a negative amount', async () => {
      await as(sales.token)
        .post(BASE)
        .send({ ...validBody, currency: 'usd' })
        .expect(400);
      await as(sales.token)
        .post(BASE)
        .send({ ...validBody, monthlyVolumeMinor: -1 })
        .expect(400);
    });

    it("rejects a SALES user reading someone else's application", async () => {
      const id = await createAs(otherSales.token);

      const res = await as(sales.token).get(`${BASE}/${id}`).expect(404);
      expect(res.body.message).toBe(messages.notFound);
    });

    it("rejects a SALES user changing someone else's application", async () => {
      const id = await createAs(otherSales.token);

      await as(sales.token)
        .patch(`${BASE}/${id}`)
        .send({ businessName: 'Hijacked' })
        .expect(404);
      await as(sales.token).delete(`${BASE}/${id}`).expect(404);

      const own = await as(otherSales.token).get(`${BASE}/${id}`).expect(200);
      expect(own.body.data.businessName).toBe(validBody.businessName);
    });

    it('edits only drafts and info-requested applications', async () => {
      const id = await createAs(sales.token);

      const edited = await as(sales.token)
        .patch(`${BASE}/${id}`)
        .send({ businessName: 'Green Fern Cafe' })
        .expect(200);
      expect(edited.body.data.businessName).toBe('Green Fern Cafe');

      await setColumns(id, { status: 'SUBMITTED' });
      const refused = await as(sales.token)
        .patch(`${BASE}/${id}`)
        .send({ businessName: 'Too late' })
        .expect(409);
      expect(refused.body.message).toBe(messages.notEditable);

      await setColumns(id, { status: 'INFO_REQUESTED' });
      await as(sales.token)
        .patch(`${BASE}/${id}`)
        .send({ ownerPhone: '+1 555 0199' })
        .expect(200);
    });

    it('deletes only drafts', async () => {
      const submitted = await createAs(sales.token);
      await setColumns(submitted, { status: 'SUBMITTED' });
      const refused = await as(sales.token)
        .delete(`${BASE}/${submitted}`)
        .expect(409);
      expect(refused.body.message).toBe(messages.notDeletable);

      const draft = await createAs(sales.token);
      await as(sales.token).delete(`${BASE}/${draft}`).expect(200);
      await as(sales.token).get(`${BASE}/${draft}`).expect(404);
    });

    it('records created, updated and deleted in the audit log with the owner email masked', async () => {
      const id = await createAs(sales.token);
      await as(sales.token)
        .patch(`${BASE}/${id}`)
        .send({ ownerEmail: 'new.owner@example.test', businessName: 'Renamed' })
        .expect(200);
      await as(sales.token).delete(`${BASE}/${id}`).expect(200);

      const trail = await auditFor(id);
      expect(trail.map((row) => row.action)).toEqual([
        'application.created',
        'application.updated',
        'application.deleted',
      ]);
      expect(trail.every((row) => row.actor_id === sales.id)).toBe(true);
      expect(trail[1].metadata).toEqual({
        changes: {
          businessName: { from: validBody.businessName, to: 'Renamed' },
          ownerEmail: { from: 'o***@example.test', to: 'n***@example.test' },
        },
      });
    });
  });

  describe('submit', () => {
    const submit = (token: string, id: string) =>
      as(token).post(`${BASE}/${id}/submissions`);

    it('submits a draft, queues one risk review and one manager email', async () => {
      const id = await createAs(sales.token);

      const res = await submit(sales.token, id).expect(202);

      expect(res.body.message).toBe(messages.submitted);
      expect(res.body.data).toMatchObject({
        status: 'SUBMITTED',
        riskStatus: 'PENDING',
        submissionNumber: 1,
      });
      expect(
        jobs.riskReviews.filter((job) => job.applicationId === id),
      ).toEqual([{ applicationId: id, submissionNumber: 1 }]);
      expect(
        jobs.submittedMails.filter((job) => job.applicationId === id),
      ).toEqual([
        { applicationId: id, submissionNumber: 1, submittedById: sales.id },
      ]);
      const trail = await auditFor(id);
      expect(trail.at(-1)).toMatchObject({
        action: 'application.submitted',
        metadata: { submissionNumber: 1, fromStatus: 'DRAFT' },
      });
    });

    it('submits only once when two requests race', async () => {
      const id = await createAs(sales.token);

      const results = await Promise.all([
        submit(sales.token, id),
        submit(sales.token, id),
      ]);

      expect(results.map((res) => res.status).sort((a, b) => a - b)).toEqual([
        202, 409,
      ]);
      expect(results.find((res) => res.status === 409)!.body.message).toBe(
        messages.notSubmittable,
      );
      expect(
        jobs.riskReviews.filter((job) => job.applicationId === id),
      ).toHaveLength(1);
    });

    it('resubmits after info is requested as the next submission', async () => {
      const id = await createAs(sales.token);
      await submit(sales.token, id).expect(202);
      await setColumns(id, { status: 'INFO_REQUESTED' });

      const res = await submit(sales.token, id).expect(202);

      expect(res.body.data.submissionNumber).toBe(2);
      expect(
        jobs.riskReviews.filter((job) => job.applicationId === id),
      ).toEqual([
        { applicationId: id, submissionNumber: 1 },
        { applicationId: id, submissionNumber: 2 },
      ]);
    });

    it("rejects submitting someone else's application", async () => {
      const id = await createAs(otherSales.token);

      await submit(sales.token, id).expect(404);
      const own = await as(otherSales.token).get(`${BASE}/${id}`).expect(200);
      expect(own.body.data.status).toBe('DRAFT');
    });

    it('rolls the submit back when the risk queue is down', async () => {
      const id = await createAs(sales.token);
      jobs.failRiskReviewOnce();

      const res = await submit(sales.token, id).expect(503);

      expect(res.body.message).toBe(messages.queueUnavailable);
      const after = await as(sales.token).get(`${BASE}/${id}`).expect(200);
      expect(after.body.data).toMatchObject({
        status: 'DRAFT',
        submissionNumber: 0,
      });
      expect((await auditFor(id)).map((row) => row.action)).toEqual([
        'application.created',
      ]);
      expect(jobs.submittedMails.some((job) => job.applicationId === id)).toBe(
        false,
      );
    });
  });

  describe('assign and decide', () => {
    let secondReviewer: { id: string; token: string };

    const inReview = async (reviewerId: string | null) => {
      const id = await createAs(sales.token);
      await setColumns(id, {
        status: 'IN_REVIEW',
        risk_status: 'LOW',
        submission_number: 1,
        assigned_reviewer_id: reviewerId,
      });
      return id;
    };
    const assign = (token: string, id: string, reviewerId: string) =>
      as(token).put(`${BASE}/${id}/reviewer`).send({ reviewerId });
    const decide = (token: string, id: string, body: object) =>
      as(token).post(`${BASE}/${id}/decisions`).send(body);
    const decisionsFor = (id: string) =>
      dataSource.query<{ decision: string; reviewer_id: string }[]>(
        `SELECT "decision", "reviewer_id" FROM "application_decisions" WHERE "application_id" = $1`,
        [id],
      );

    beforeAll(async () => {
      secondReviewer = await signIn('second-reviewer@test.test', 'REVIEWER');
    });

    it('assigns a reviewer whose role grants applications.review', async () => {
      const id = await createAs(sales.token);
      await setColumns(id, { status: 'SUBMITTED', submission_number: 1 });

      const res = await assign(admin.token, id, reviewer.id).expect(200);

      expect(res.body.message).toBe(messages.reviewerAssigned);
      expect(res.body.data.assignedReviewerId).toBe(reviewer.id);
      expect((await auditFor(id)).at(-1)).toMatchObject({
        action: 'application.reviewer_assigned',
        actor_id: admin.id,
        metadata: { reviewerId: reviewer.id, previousReviewerId: null },
      });
    });

    it('lets only applications.assign.reviewer assign', async () => {
      const id = await inReview(null);

      await assign(sales.token, id, reviewer.id).expect(403);
      await assign(reviewer.token, id, reviewer.id).expect(403);
    });

    it('emails the reviewer when they are assigned', async () => {
      const id = await inReview(null);

      await assign(admin.token, id, reviewer.id).expect(200);
      await assign(admin.token, id, secondReviewer.id).expect(200);

      expect(
        jobs.reviewerAssignedMails.filter((mail) => mail.applicationId === id),
      ).toEqual([
        { applicationId: id, reviewerId: reviewer.id, assignedById: admin.id },
        {
          applicationId: id,
          reviewerId: secondReviewer.id,
          assignedById: admin.id,
        },
      ]);
    });

    it('emails the creator once a decision is recorded, and never for a refused one', async () => {
      const id = await inReview(reviewer.id);
      await decide(secondReviewer.token, id, { decision: 'APPROVED' }).expect(
        404,
      );
      expect(
        jobs.decidedMails.filter((mail) => mail.applicationId === id),
      ).toEqual([]);

      await decide(reviewer.token, id, {
        decision: 'INFO_REQUESTED',
        note: 'Upload proof of address',
      }).expect(201);

      const [{ id: decisionId }] = await dataSource.query<{ id: string }[]>(
        `SELECT "id" FROM "application_decisions" WHERE "application_id" = $1`,
        [id],
      );
      expect(
        jobs.decidedMails.filter((mail) => mail.applicationId === id),
      ).toEqual([{ applicationId: id, decisionId }]);
    });

    it('refuses a reviewer without applications.review or with an inactive account', async () => {
      const id = await inReview(null);
      const inactive = await signIn('inactive-reviewer@test.test', 'REVIEWER');
      await dataSource.query(
        `UPDATE "users" SET "status" = 'INACTIVE' WHERE "id" = $1`,
        [inactive.id],
      );

      const notReviewer = await assign(admin.token, id, otherSales.id).expect(
        400,
      );
      expect(notReviewer.body.message).toBe(messages.reviewerNotEligible);
      await assign(admin.token, id, inactive.id).expect(400);
      await assign(
        admin.token,
        id,
        '00000000-0000-4000-8000-000000000000',
      ).expect(400);
    });

    it('refuses to make the creator the reviewer of their own application', async () => {
      await roleWith('REQUESTS_AND_REVIEWS', [
        'applications.request',
        'applications.review',
      ]);
      const both = await signIn(
        'self-review@test.test',
        'REQUESTS_AND_REVIEWS',
      );
      const own = await createAs(both.token);
      await setColumns(own, { status: 'IN_REVIEW', submission_number: 1 });

      const res = await assign(admin.token, own, both.id).expect(400);
      expect(res.body.message).toBe(messages.creatorCannotReview);

      const adminOwn = await createAs(admin.token);
      await setColumns(adminOwn, { status: 'IN_REVIEW', submission_number: 1 });
      await assign(admin.token, adminOwn, admin.id).expect(400);
      await decide(admin.token, adminOwn, { decision: 'APPROVED' }).expect(403);
    });

    it('refuses assignment before submit', async () => {
      const id = await createAs(sales.token);

      const res = await assign(admin.token, id, reviewer.id).expect(409);
      expect(res.body.message).toBe(messages.notAssignable);
    });

    it('lets only the assigned reviewer decide', async () => {
      const id = await inReview(reviewer.id);

      await decide(secondReviewer.token, id, { decision: 'APPROVED' }).expect(
        404,
      );
      const adminTry = await decide(admin.token, id, {
        decision: 'APPROVED',
      }).expect(403);
      expect(adminTry.body.message).toBe(messages.notAssignedReviewer);
      await decide(sales.token, id, { decision: 'APPROVED' }).expect(403);
      expect(await decisionsFor(id)).toEqual([]);
    });

    it('approves only while IN_REVIEW', async () => {
      const id = await inReview(reviewer.id);

      const res = await decide(reviewer.token, id, {
        decision: 'APPROVED',
      }).expect(201);

      expect(res.body.message).toBe(messages.decided);
      expect(res.body.data.status).toBe('APPROVED');
      const again = await decide(reviewer.token, id, {
        decision: 'REJECTED',
        note: 'Changed my mind',
      }).expect(409);
      expect(again.body.message).toBe(messages.invalidTransition);
      expect(await decisionsFor(id)).toEqual([
        { decision: 'APPROVED', reviewer_id: reviewer.id },
      ]);
      expect((await auditFor(id)).at(-1)).toMatchObject({
        action: 'application.decided',
        actor_id: reviewer.id,
        metadata: { decision: 'APPROVED', fromStatus: 'IN_REVIEW' },
      });
    });

    it('sends a request for info back to SALES to edit and resubmit', async () => {
      const id = await inReview(reviewer.id);

      await decide(reviewer.token, id, {
        decision: 'INFO_REQUESTED',
        note: 'Upload proof of address',
      }).expect(201);

      await as(sales.token)
        .patch(`${BASE}/${id}`)
        .send({ ownerPhone: '+1 555 0200' })
        .expect(200);
      const resubmitted = await as(sales.token)
        .post(`${BASE}/${id}/submissions`)
        .expect(202);
      expect(resubmitted.body.data.submissionNumber).toBe(2);
    });

    it('requires a note to reject or request info', async () => {
      const id = await inReview(reviewer.id);

      await decide(reviewer.token, id, { decision: 'REJECTED' }).expect(400);
      await decide(reviewer.token, id, {
        decision: 'INFO_REQUESTED',
        note: '   ',
      }).expect(400);
      expect(await decisionsFor(id)).toEqual([]);
    });

    it("fails the old reviewer's decision after a reassignment", async () => {
      const id = await inReview(reviewer.id);
      await assign(admin.token, id, secondReviewer.id).expect(200);

      await decide(reviewer.token, id, { decision: 'APPROVED' }).expect(404);

      expect(await decisionsFor(id)).toEqual([]);
      await decide(secondReviewer.token, id, { decision: 'APPROVED' }).expect(
        201,
      );
    });

    it('returns the audit trail to ADMIN only, oldest first, with the email masked', async () => {
      const id = await createAs(sales.token);
      await as(sales.token)
        .patch(`${BASE}/${id}`)
        .send({ ownerEmail: 'new.owner@example.test' })
        .expect(200);
      await as(sales.token).post(`${BASE}/${id}/submissions`).expect(202);

      const res = await as(admin.token)
        .get(`${BASE}/${id}/audit-logs`)
        .expect(200);

      expect(res.body.message).toBe(messages.auditListed);
      expect(
        res.body.data.map((row: { action: string }) => row.action),
      ).toEqual([
        'application.created',
        'application.updated',
        'application.submitted',
      ]);
      expect(JSON.stringify(res.body.data)).not.toContain('new.owner@');
      expect(res.body.data[1].metadata.changes.ownerEmail.to).toBe(
        'n***@example.test',
      );
      expect(res.body.meta).toMatchObject({ total: 3 });
      await as(sales.token).get(`${BASE}/${id}/audit-logs`).expect(403);
      await as(reviewer.token).get(`${BASE}/${id}/audit-logs`).expect(403);
    });
  });

  describe('permission combinations', () => {
    let othersApplication: string;
    let assignedToCaller: string;

    // one application assigned to the caller and one that isn't, both IN_REVIEW
    const prepare = async (callerId: string) => {
      othersApplication = await createAs(otherSales.token);
      assignedToCaller = await createAs(otherSales.token);
      await setColumns(othersApplication, {
        status: 'IN_REVIEW',
        submission_number: 1,
        assigned_reviewer_id: reviewer.id,
      });
      await setColumns(assignedToCaller, {
        status: 'IN_REVIEW',
        submission_number: 1,
        assigned_reviewer_id: callerId,
      });
    };
    const decide = (token: string, id: string) =>
      as(token).post(`${BASE}/${id}/decisions`).send({ decision: 'APPROVED' });
    const decisionCount = async (id: string) =>
      (
        await dataSource.query<{ count: number }[]>(
          `SELECT count(*)::int AS "count" FROM "application_decisions" WHERE "application_id" = $1`,
          [id],
        )
      )[0].count;
    const listIds = async (token: string) =>
      (await as(token).get(`${BASE}?limit=100`).expect(200)).body.data.map(
        (row: { id: string }) => row.id,
      ) as string[];

    it('review + view_all: lists everything, opens and decides only what is assigned', async () => {
      await roleWith('REVIEWER_LIST_ALL', [
        'applications.review',
        'applications.view_all',
      ]);
      const caller = await signIn('combo-1@test.test', 'REVIEWER_LIST_ALL');
      await prepare(caller.id);

      expect(await listIds(caller.token)).toEqual(
        expect.arrayContaining([othersApplication, assignedToCaller]),
      );
      await as(caller.token).get(`${BASE}/${othersApplication}`).expect(404);
      await as(caller.token).get(`${BASE}/${assignedToCaller}`).expect(200);

      await decide(caller.token, othersApplication).expect(404);
      expect(await decisionCount(othersApplication)).toBe(0);
      await decide(caller.token, assignedToCaller).expect(201);
    });

    it('review + view_all + view: opens everything, still decides only what is assigned', async () => {
      await roleWith('REVIEWER_READ_ALL', [
        'applications.review',
        'applications.view_all',
        'applications.view',
      ]);
      const caller = await signIn('combo-2@test.test', 'REVIEWER_READ_ALL');
      await prepare(caller.id);

      const opened = await as(caller.token)
        .get(`${BASE}/${othersApplication}`)
        .expect(200);
      expect(opened.body.data).toHaveProperty('decisions');

      const refused = await decide(caller.token, othersApplication).expect(403);
      expect(refused.body.message).toBe(messages.notAssignedReviewer);
      expect(await decisionCount(othersApplication)).toBe(0);
      await decide(caller.token, assignedToCaller).expect(201);
    });

    it("review + view_all + view: still can't write, assign or read the audit trail", async () => {
      const caller = await signIn('combo-2b@test.test', 'REVIEWER_READ_ALL');
      await prepare(caller.id);

      await as(caller.token).post(BASE).send(validBody).expect(403);
      await as(caller.token)
        .patch(`${BASE}/${othersApplication}`)
        .send({ businessName: 'x' })
        .expect(403);
      await as(caller.token)
        .put(`${BASE}/${othersApplication}/reviewer`)
        .send({ reviewerId: caller.id })
        .expect(403);
      await as(caller.token)
        .get(`${BASE}/${othersApplication}/audit-logs`)
        .expect(403);
    });

    it('request + review: sees own and assigned, decides only assigned, never reviews own', async () => {
      await roleWith('SALES_AND_REVIEWER', [
        'applications.request',
        'applications.review',
      ]);
      const caller = await signIn('combo-3@test.test', 'SALES_AND_REVIEWER');
      await prepare(caller.id);
      const own = await createAs(caller.token);
      await as(caller.token).post(`${BASE}/${own}/submissions`).expect(202);

      const visible = await listIds(caller.token);
      expect(visible).toEqual(expect.arrayContaining([own, assignedToCaller]));
      expect(visible).not.toContain(othersApplication);

      await decide(caller.token, othersApplication).expect(404);
      await decide(caller.token, assignedToCaller).expect(201);

      await as(caller.token)
        .put(`${BASE}/${own}/reviewer`)
        .send({ reviewerId: caller.id })
        .expect(403);
      const ownReview = await as(admin.token)
        .put(`${BASE}/${own}/reviewer`)
        .send({ reviewerId: caller.id })
        .expect(400);
      expect(ownReview.body.message).toBe(messages.creatorCannotReview);
    });

    it('applications.manage: passes every permission check, but the row rules still apply', async () => {
      await roleWith('APPLICATION_MANAGER', ['applications.manage']);
      const caller = await signIn('combo-4@test.test', 'APPLICATION_MANAGER');
      await prepare(caller.id);
      const othersDraft = await createAs(otherSales.token);

      expect(await listIds(caller.token)).toEqual(
        expect.arrayContaining([othersApplication, othersDraft]),
      );
      await as(caller.token).get(`${BASE}/${othersDraft}`).expect(200);
      await createAs(caller.token);

      // only the creator edits, only the assigned reviewer decides
      await as(caller.token)
        .patch(`${BASE}/${othersDraft}`)
        .send({ businessName: 'x' })
        .expect(404);
      const refused = await decide(caller.token, othersApplication).expect(403);
      expect(refused.body.message).toBe(messages.notAssignedReviewer);
      expect(await decisionCount(othersApplication)).toBe(0);
      await as(caller.token)
        .get(`${BASE}/${othersApplication}/audit-logs`)
        .expect(403);
    });

    it("applications.manage: can assign itself to someone else's application and then decide it", async () => {
      const caller = await signIn('combo-5@test.test', 'APPLICATION_MANAGER');
      await prepare(caller.id);

      await as(caller.token)
        .put(`${BASE}/${othersApplication}/reviewer`)
        .send({ reviewerId: caller.id })
        .expect(200);
      await decide(caller.token, othersApplication).expect(201);

      const actions = (await auditFor(othersApplication)).map(
        (row) => `${row.action}:${row.actor_id === caller.id}`,
      );
      expect(actions.slice(-2)).toEqual([
        'application.reviewer_assigned:true',
        'application.decided:true',
      ]);
    });

    it("review + assign.reviewer: can assign itself to someone else's application and then decide it", async () => {
      await roleWith('REVIEWER_AND_ASSIGNER', [
        'applications.review',
        'applications.assign.reviewer',
      ]);
      const caller = await signIn('combo-6@test.test', 'REVIEWER_AND_ASSIGNER');
      await prepare(caller.id);

      await decide(caller.token, othersApplication).expect(404);
      await as(caller.token)
        .put(`${BASE}/${othersApplication}/reviewer`)
        .send({ reviewerId: caller.id })
        .expect(200);
      await decide(caller.token, othersApplication).expect(201);
    });
  });

  describe('reads scoped by permission', () => {
    let ownA: string;
    let ownB: string;
    let assigned: string;

    const idsFrom = (res: request.Response) =>
      res.body.data.map((row: { id: string }) => row.id) as string[];

    beforeAll(async () => {
      ownA = await createAs(sales.token);
      ownB = await createAs(otherSales.token);
      assigned = await createAs(otherSales.token);
      await setColumns(assigned, {
        status: 'IN_REVIEW',
        assigned_reviewer_id: reviewer.id,
      });
    });

    it('lists only what the caller may see', async () => {
      const all = idsFrom(
        await as(admin.token).get(`${BASE}?limit=100`).expect(200),
      );
      expect(all).toEqual(expect.arrayContaining([ownA, ownB, assigned]));

      const salesList = await as(sales.token)
        .get(`${BASE}?limit=100`)
        .expect(200);
      expect(idsFrom(salesList)).toContain(ownA);
      expect(idsFrom(salesList)).not.toContain(ownB);
      expect(
        salesList.body.data.every(
          (row: { createdById: string }) => row.createdById === sales.id,
        ),
      ).toBe(true);

      const reviewerList = await as(reviewer.token)
        .get(`${BASE}?limit=100`)
        .expect(200);
      expect(idsFrom(reviewerList)).toContain(assigned);
      expect(idsFrom(reviewerList)).not.toContain(ownB);
      expect(
        reviewerList.body.data.every(
          (row: { assignedReviewerId: string }) =>
            row.assignedReviewerId === reviewer.id,
        ),
      ).toBe(true);
    });

    it('opens only what the caller may see', async () => {
      await as(admin.token).get(`${BASE}/${ownB}`).expect(200);
      await as(reviewer.token).get(`${BASE}/${assigned}`).expect(200);
      await as(reviewer.token).get(`${BASE}/${ownB}`).expect(404);

      const detail = await as(sales.token).get(`${BASE}/${ownA}`).expect(200);
      expect(detail.body.data).toMatchObject({
        id: ownA,
        riskChecks: [],
        decisions: [],
      });
    });

    it('filters the list by status', async () => {
      const res = await as(admin.token)
        .get(`${BASE}?status=IN_REVIEW&limit=100`)
        .expect(200);
      expect(idsFrom(res)).toContain(assigned);
      expect(
        res.body.data.every(
          (row: { status: string }) => row.status === 'IN_REVIEW',
        ),
      ).toBe(true);
    });

    it('counts only visible rows in the page total', async () => {
      await roleWith('REQUEST_AND_REVIEW', [
        'applications.request',
        'applications.review',
      ]);
      const both = await signIn('both@test.test', 'REQUEST_AND_REVIEW');
      await createAs(both.token);
      await setColumns(ownB, { assigned_reviewer_id: both.id });

      const res = await as(both.token).get(`${BASE}?limit=1`).expect(200);
      expect(res.body.data).toHaveLength(1);
      expect(res.body.meta).toMatchObject({ total: 2, totalPages: 2 });
    });

    it('lets view_all list but not open others without view', async () => {
      await roleWith('LISTER', ['applications.view_all']);
      const lister = await signIn('lister@test.test', 'LISTER');

      const list = await as(lister.token).get(`${BASE}?limit=100`).expect(200);
      expect(idsFrom(list)).toEqual(expect.arrayContaining([ownA, ownB]));
      await as(lister.token).get(`${BASE}/${ownA}`).expect(403);
    });

    it('answers 403 to a reader with none of the read permissions', async () => {
      await roleWith('NOTHING_HERE', ['roles.view']);
      const outsider = await signIn('outsider@test.test', 'NOTHING_HERE');

      const res = await as(outsider.token).get(BASE).expect(403);
      expect(res.body.message).toBe(messages.noReadPermission);
      await as(outsider.token).get(`${BASE}/${ownA}`).expect(403);
    });
  });

  describe('schema', () => {
    it('refuses to change or delete an audit row', async () => {
      const [{ id }] = await dataSource.query<{ id: string }[]>(
        `INSERT INTO "audit_logs" ("actor_id", "actor_type", "action", "auditable_type", "auditable_id", "metadata")
         VALUES ($1, 'USER', 'application.created', 'merchant_application', gen_random_uuid(), '{}')
         RETURNING "id"`,
        [sales.id],
      );

      await expect(
        dataSource.query(
          `UPDATE "audit_logs" SET "action" = 'x' WHERE "id" = $1`,
          [id],
        ),
      ).rejects.toThrow(/append-only/);
      await expect(
        dataSource.query(`DELETE FROM "audit_logs" WHERE "id" = $1`, [id]),
      ).rejects.toThrow(/append-only/);
    });

    it('rejects an auditable type outside the known list', async () => {
      await expect(
        dataSource.query(
          `INSERT INTO "audit_logs" ("actor_type", "action", "auditable_type", "auditable_id")
           VALUES ('SYSTEM', 'x', 'spaceship', gen_random_uuid())`,
        ),
      ).rejects.toThrow(/CHK_audit_logs_auditable_type/);
    });

    it('rejects a negative monthly volume at the database', async () => {
      await expect(
        insertApplication({ monthly_volume_minor: -1 }),
      ).rejects.toThrow(/CHK_merchant_applications_monthly_volume/);
    });

    it('allows one risk check per submission', async () => {
      const applicationId = await insertApplication();
      const insertCheck = () =>
        dataSource.query(
          `INSERT INTO "risk_checks" ("application_id", "submission_number", "provider")
           VALUES ($1, 1, 'fake-kyb')`,
          [applicationId],
        );

      await insertCheck();
      await expect(insertCheck()).rejects.toThrow(/UQ_risk_checks_submission/);
    });
  });
});
