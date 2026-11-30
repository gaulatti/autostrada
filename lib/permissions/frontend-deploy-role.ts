import { Aws, Stack } from 'aws-cdk-lib';
import { Distribution } from 'aws-cdk-lib/aws-cloudfront';
import { Role, WebIdentityPrincipal } from 'aws-cdk-lib/aws-iam';
import { IBucket } from 'aws-cdk-lib/aws-s3';

/**
 * CDK context key that turns the role on: `cdk deploy -c frontendDeployRole=true`.
 * Off by default, so merging this code changes nothing in production (autostrada#2).
 */
export const FRONTEND_DEPLOY_ROLE_CONTEXT = 'frontendDeployRole';

export const FRONTEND_DEPLOY_ROLE_NAME = 'autostrada-frontend-github-deploy';

/** Only the main branch of gaulatti/autostrada-frontend may assume the role. */
export const FRONTEND_DEPLOY_SUBJECT = 'repo:gaulatti/autostrada-frontend:ref:refs/heads/main';

const GITHUB_OIDC_HOST = 'token.actions.githubusercontent.com';

/**
 * The role autostrada-frontend's deploy workflow assumes through the account's
 * existing GitHub OIDC provider, replacing the long-lived access key of
 * `autostrada-github-actions-user`. Its rights are the same grants that user gets:
 * read/write on the frontend bucket and CreateInvalidation on the distribution.
 */
export const createFrontendDeployRole = (stack: Stack, frontendBucket: IBucket, distribution: Distribution) => {
  const enabled = String(stack.node.tryGetContext(FRONTEND_DEPLOY_ROLE_CONTEXT) ?? 'false') === 'true';
  if (!enabled) {
    return { frontendDeployRole: undefined };
  }

  /**
   * The provider already exists in the account; it is referenced, never created.
   */
  const providerArn = `arn:${Aws.PARTITION}:iam::${Aws.ACCOUNT_ID}:oidc-provider/${GITHUB_OIDC_HOST}`;

  const frontendDeployRole = new Role(stack, `${stack.stackName}FrontendGithubDeployRole`, {
    roleName: FRONTEND_DEPLOY_ROLE_NAME,
    description: 'Deploys gaulatti/autostrada-frontend main to S3 and invalidates CloudFront (GitHub OIDC).',
    assumedBy: new WebIdentityPrincipal(providerArn, {
      StringEquals: {
        [`${GITHUB_OIDC_HOST}:aud`]: 'sts.amazonaws.com',
        [`${GITHUB_OIDC_HOST}:sub`]: FRONTEND_DEPLOY_SUBJECT,
      },
    }),
  });

  frontendBucket.grantReadWrite(frontendDeployRole);
  distribution.grantCreateInvalidation(frontendDeployRole);

  return { frontendDeployRole };
};
