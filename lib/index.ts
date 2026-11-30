import * as cdk from 'aws-cdk-lib';
import { ArnPrincipal, Role } from 'aws-cdk-lib/aws-iam';
import { LogGroup, RetentionDays } from 'aws-cdk-lib/aws-logs';
import { Construct } from 'constructs';
import { createCNAME, createDistribution, createHostedZone, createZoneCertificate } from './network';
import { createPermissions } from './permissions';
import { createFrontendDeployRole } from './permissions/frontend-deploy-role';
import { createBuckets } from './storage';

export class AutostradaStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    /**
     * Create Hosted Zone
     */
    const { hostedZone } = createHostedZone(this);

    /**
     * Create Certificate
     */
    const { certificate } = createZoneCertificate(this);

    /**
     * Create Buckets
     */
    const { frontendBucket, assetsBucket } = createBuckets(this);

    /**
     * Creates the permissions for the GitHub Actions autobuild.
     */
    const { githubActionsUser } = createPermissions(this);

    /**
     * Storage (S3)
     */
    frontendBucket.grantReadWrite(githubActionsUser);

    /**
     * The ECR repositories were deleted out of band (stack drift, autostrada#2);
     * no workflow pushes images here any more, so they are no longer declared.
     * CDK's default RETAIN policy orphans them from the stack without a delete.
     */

    /**
     * Log Group
     */
    new LogGroup(this, `${this.stackName}ServiceLogGroup`, {
      logGroupName: '/services/autostrada',
      retention: RetentionDays.ONE_WEEK,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });
    new LogGroup(this, `${this.stackName}N8nPluginLogGroup`, {
      logGroupName: '/n8n/plugin/autostrada',
      retention: RetentionDays.ONE_WEEK,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    /**
     * Creates the distribution for the frontend.
     */
    const { distribution } = createDistribution(this, frontendBucket, certificate);
    distribution.grantCreateInvalidation(githubActionsUser);

    /**
     * GitHub OIDC deploy role for autostrada-frontend (autostrada#2), off unless
     * deployed with `-c frontendDeployRole=true`.
     */
    createFrontendDeployRole(this, frontendBucket, distribution);

    /**
     * Creates the CNAME for the distribution.
     */
    createCNAME(this, hostedZone, distribution);

    /**
     * Service Role
     */
    const serviceRole = new Role(this, `${this.stackName}ServiceRole`, {
      assumedBy: new ArnPrincipal(process.env.SERVICE_ROLE_ARN!),
      roleName: `${this.stackName}ServiceRole`,
    });
  }
}
