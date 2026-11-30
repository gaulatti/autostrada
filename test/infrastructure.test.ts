import * as cdk from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import { AutostradaStack } from '../lib';

const synthesize = (context: Record<string, string> = {}) => {
  process.env.HOSTED_ZONE_ID = 'Z0000000000000';
  process.env.HOSTED_ZONE_NAME = 'example.invalid';
  process.env.HOSTED_ZONE_CERTIFICATE = 'arn:aws:acm:us-east-1:111111111111:certificate/00000000-0000-0000-0000-000000000000';
  process.env.SERVICE_ROLE_ARN = 'arn:aws:iam::111111111111:role/autostrada-service';

  const app = new cdk.App({ context });
  return Template.fromStack(new AutostradaStack(app, 'Autostrada'));
};

test('does not expose deployment credentials through stack outputs', () => {
  const template = synthesize().toJSON();
  const outputs = JSON.stringify(template.Outputs ?? {});

  expect(outputs).not.toContain('AutostradaGithubActionsAccessKey');
  expect(outputs).not.toContain('SecretAccessKey');
});

test('does not declare the out-of-band-deleted ECR repositories', () => {
  synthesize().resourceCountIs('AWS::ECR::Repository', 0);
});

test('declares no deploy role unless the frontendDeployRole flag is on', () => {
  const roles = synthesize().findResources('AWS::IAM::Role', { Properties: { RoleName: 'autostrada-frontend-github-deploy' } });
  expect(Object.keys(roles)).toHaveLength(0);
});

test('the frontend deploy role trusts only autostrada-frontend main through GitHub OIDC', () => {
  const template = synthesize({ frontendDeployRole: 'true' });
  const roles = template.findResources('AWS::IAM::Role', { Properties: { RoleName: 'autostrada-frontend-github-deploy' } });
  expect(Object.keys(roles)).toHaveLength(1);
  const [roleId] = Object.keys(roles);
  template.hasResourceProperties('AWS::IAM::Role', {
    RoleName: 'autostrada-frontend-github-deploy',
    AssumeRolePolicyDocument: {
      Statement: [
        {
          Action: 'sts:AssumeRoleWithWebIdentity',
          Effect: 'Allow',
          Condition: {
            StringEquals: {
              'token.actions.githubusercontent.com:aud': 'sts.amazonaws.com',
              'token.actions.githubusercontent.com:sub': 'repo:gaulatti/autostrada-frontend:ref:refs/heads/main',
            },
          },
        },
      ],
    },
  });
  const policies = JSON.stringify(
    Object.values(template.findResources('AWS::IAM::Policy')).filter((p) => JSON.stringify(p).includes(roleId)),
  );
  expect(policies).toContain('cloudfront:CreateInvalidation');
  expect(policies).toContain('s3:PutObject');
  expect(policies).not.toContain('iam:');
});
