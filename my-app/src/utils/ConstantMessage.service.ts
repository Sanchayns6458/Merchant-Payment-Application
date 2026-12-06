import { Injectable } from '@nestjs/common';

// Every user-facing text in the app lives here, grouped by feature.
// Runtime code injects the service (this.constantMessage.messages.healthCheck.success);
// decorators read the static copy (ConstantMessageService.messages...) because they run before DI exists.
@Injectable()
export class ConstantMessageService {
  static readonly messages = {
    swagger: {
      title: 'Merchant Payment Application Management System API',
      description: 'Merchant payments and operations platform',
      docsTag: 'Docs',
      docsSummary: 'This OpenAPI document',
      docsResponse: 'The OpenAPI document',
    },
    common: {
      success: 'success',
      statusDescription: 'true when the request succeeded, false otherwise',
      messageDescription: 'Human-readable result of the request',
      internalServerError: 'Internal server error',
      internalServerErrorResponse: 'Unexpected server error',
    },
    auth: {
      tag: 'Auth',
      loginSummary: 'Sign in with email and password',
      loginOkResponse: 'Signed in. Send data.accessToken as a Bearer token.',
      loginSuccess: 'Login successful',
      invalidCredentials: 'Invalid email or password',
      tooManyAttempts: 'Too many sign-in attempts. Try again in a minute.',
      invalidBodyResponse: 'The request body failed validation',
      tooManyAttemptsResponse:
        'Too many sign-in attempts. Retry after the seconds in Retry-After.',
      meSummary: 'Get the signed-in user',
      meOkResponse: 'The signed-in user with role and permissions',
      unauthorizedResponse: 'Missing, invalid or expired token',
      forbiddenResponse: 'Signed in, but the role lacks the permission',
    },
    users: {
      tag: 'Users',
      listSummary: 'List users, one page at a time',
      listOkResponse: 'One page of users, without passwords',
      viewSummary: 'Get one user',
      createSummary: 'Create a user',
      updateSummary:
        "Edit a user's name, contact number, status or role. Name and contact number need users.update, status needs users.status.manage, roleId needs users.role.manage; users.manage covers all three",
      listed: 'Users fetched',
      fetched: 'User fetched',
      created: 'User created',
      updated: 'User updated',
      notFound: 'User not found',
      emailTaken: 'Email already in use',
      unknownRole: 'Unknown role',
      ownRole: "You can't change your own role",
      ownStatus: "You can't change your own status",
      updateForbidden:
        'Editing a name or contact number needs users.manage or users.update',
      statusForbidden:
        'Changing a status needs users.manage or users.status.manage',
      roleForbidden: 'Changing a role needs users.manage or users.role.manage',
    },
    merchantApplications: {
      tag: 'Merchant applications',
      listSummary:
        'List applications: all with applications.view_all, otherwise your own and those assigned to you',
      viewSummary:
        'Get one application: any with applications.view, otherwise your own or one assigned to you',
      createSummary: 'Create a draft application',
      updateSummary: 'Edit your draft or info-requested application',
      deleteSummary: 'Delete your draft application',
      submitSummary:
        'Submit your application for review; the risk check runs in the background',
      assignSummary: 'Assign a reviewer to a submitted application',
      decideSummary:
        'Approve, reject or request more information on an application assigned to you',
      auditSummary: "An application's audit trail, oldest first",
      listed: 'Applications fetched',
      fetched: 'Application fetched',
      created: 'Application created',
      updated: 'Application updated',
      deleted: 'Application deleted',
      submitted: 'Application submitted; the risk check runs in the background',
      reviewerAssigned: 'Reviewer assigned',
      decided: 'Decision recorded',
      auditListed: 'Audit trail fetched',
      notFound: 'Application not found',
      notEditable:
        'Only a draft or an application waiting for more information can be edited',
      notDeletable: 'Only a draft can be deleted',
      notSubmittable:
        'Only a draft or an application waiting for more information can be submitted',
      notAssignable:
        'A reviewer can be assigned only after the application is submitted and before it is decided',
      reviewerNotEligible:
        'The reviewer must be an active user whose role grants applications.review',
      creatorCannotReview:
        "An application can't be reviewed by the person who created it",
      notAssignedReviewer:
        'Only the reviewer assigned to this application can record a decision',
      invalidTransition:
        'A decision can be recorded only while the application is in review',
      noteRequired: 'A note is required to reject or request information',
      queueUnavailable:
        'The review queue is unavailable, so nothing was submitted. Try again shortly',
      noReadPermission:
        'Reading applications needs applications.view_all, view, request or review',
    },
    roles: {
      tag: 'Roles',
      listSummary: 'List roles with permission and user counts',
      viewSummary: 'Get one role with its permissions',
      createSummary: 'Create a role',
      updateSummary: 'Rename a role or change its status',
      deleteSummary: 'Delete a role that no user has',
      permissionsSummary:
        'Assign permissions to a role, keeping the ones it already has',
      removePermissionSummary: 'Remove one permission from a role',
      listed: 'Roles fetched',
      fetched: 'Role fetched',
      created: 'Role created',
      updated: 'Role updated',
      permissionsAssigned: 'Permissions assigned',
      permissionRemoved: 'Permission removed',
      deleted: 'Role deleted',
      notFound: 'Role not found',
      nameTaken: 'A role with this name already exists',
      ownRole: "You can't change your own role",
      builtInRename: "Built-in roles can't be renamed",
      builtInDeactivate: "Built-in roles can't be deactivated",
      builtInDelete: "Built-in roles can't be deleted",
      inUse: "Reassign this role's users before deleting it",
      lastManage: 'At least one active role must keep roles.manage',
      unknownPermissions: 'Unknown permissions',
      permissionNotAssigned: "This role doesn't have that permission",
    },
    permissions: {
      tag: 'Permissions',
      listSummary: 'List permissions',
      viewSummary: 'Get one permission and the roles that have it',
      updateSummary: "Rename a permission (the handle can't change)",
      listed: 'Permissions fetched',
      fetched: 'Permission fetched',
      updated: 'Permission updated',
      notFound: 'Permission not found',
    },
    mail: {
      invitedSubject:
        'You have been invited to the Merchant Payment Application Management System',
      greeting: 'Hi',
      invitedBody: 'An account has been created for you with the role',
      invitedSignIn: 'Sign in with this email address at',
      invitedPassword:
        'Your administrator will give you your password separately. It is never sent by email.',
      statusActivatedSubject:
        'Your Merchant Payment Application Management System account is active again',
      statusDeactivatedSubject:
        'Your Merchant Payment Application Management System account has been deactivated',
      statusActivatedBody:
        'Your account has been reactivated. You can sign in again.',
      statusDeactivatedBody:
        'Your account has been deactivated, so you can no longer sign in. Contact your administrator if this is unexpected.',
      roleChangedSubject:
        'Your Merchant Payment Application Management System role has changed',
      roleChangedBody: 'Your role has changed from',
      roleChangedTo: 'to',
      roleChangedNote:
        'What you can see and do in the Merchant Payment Application Management System changes with it, starting with your next request.',
      applicationSubmittedSubject: 'New merchant application:',
      applicationResubmittedSubject: 'Merchant application resubmitted:',
      applicationSubmittedBody:
        'A new merchant application has been submitted and sent for risk analysis.',
      applicationResubmittedBody:
        'A merchant application has been resubmitted and sent for risk analysis.',
      applicationBusiness: 'Business',
      applicationLegalName: 'Legal name',
      applicationSubmission: 'Submission',
      applicationSubmittedBy: 'Submitted by',
      applicationSubmittedAt: 'Submitted at',
      applicationNextStep:
        'Once the risk analysis is complete, please assign a reviewer so the application can be reviewed.',
      regards: 'Regards,',
      riskPassedSubject: 'Risk check passed:',
      riskNotPassedSubject: 'Risk check did not pass:',
      riskPassedBody:
        'The merchant application below has passed the automatic risk check.',
      riskNotPassedBody:
        'The merchant application below did not pass the automatic risk check.',
      riskLevel: 'Risk level',
      riskScore: 'score',
      riskLevelUnavailable: 'not available',
      riskReasons: 'Reasons',
      riskReasonHighAverageTicket: 'Average ticket is above 500.00',
      riskReasonHighMonthlyVolume:
        'Expected monthly card volume is above 100,000.00',
      riskReasonSoleProprietor: 'The business is a sole proprietorship',
      riskReasonCheckFailed:
        'The risk check could not be completed after every retry',
      riskPassedNextStep:
        'Please assign a reviewer, or review the application if it is already assigned to you.',
      reviewerAssignedSubject: 'Merchant application assigned to you:',
      reviewerAssignedBody:
        'has assigned you to review the merchant application below.',
      reviewerAssignedNextStep:
        'Please review the application and record your decision: approve it, reject it or request more information.',
      decidedBody: 'has reviewed your merchant application and',
      decision: 'Decision',
      reviewerNote: 'Reviewer note',
      reviewedBy: 'Reviewed by',
      approvedSubject: 'Merchant application approved:',
      approvedAction: 'approved it.',
      approvedLabel: 'Approved',
      approvedNextStep: 'No further action is needed.',
      rejectedSubject: 'Merchant application rejected:',
      rejectedAction: 'rejected it.',
      rejectedLabel: 'Rejected',
      rejectedNextStep:
        'The application is closed. Contact the reviewer if you have questions about the decision.',
      infoRequestedSubject: 'More information needed for merchant application:',
      infoRequestedAction: 'requested more information.',
      infoRequestedLabel: 'More information requested',
      infoRequestedNextStep:
        'Please update the application with the requested information and submit it again.',
      riskNotPassedNextStep:
        'Please look into these reasons before deciding how to proceed with the application.',
      signature: 'Merchant Payment Application Management System',
    },
    healthCheck: {
      tag: 'Health Check',
      success: 'success',
      appSummary: 'Check that the service is up',
      appOkResponse: 'The service is up',
      databaseSummary: 'Check the PostgreSQL connection',
      databaseOkResponse: 'PostgreSQL answered the ping',
      databaseDown: 'Database connection failed',
      databaseDownResponse:
        'PostgreSQL is unreachable or did not answer in time',
      redisSummary: 'Check the Redis connection',
      redisOkResponse: 'Redis answered the ping',
      redisDown: 'Redis connection failed',
      redisDownResponse: 'Redis is unreachable or did not answer in time',
    },
  } as const;

  readonly messages = ConstantMessageService.messages;
}
