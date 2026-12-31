import test from 'node:test';
import assert from 'node:assert/strict';
import {assessHostCapabilities} from '../release/g451309-host-preflight.mjs';

test('G45.13.09 marks an incomplete host inventory as not qualified',()=>{
 const report=assessHostCapabilities({target:'synthetic-cpanel',checks:{
  node:{available:true},php:{available:true},postgresClient:{available:false},postgrest:{available:false}
 }});
 assert.deepEqual(report.missingPrerequisites,['postgresClient','postgrest']);
 assert.equal(report.compatibilityStatus,'not-qualified');
 assert.equal(report.publication,'blocked');
 assert.equal(report.hostIdentityVerified,false);
});

test('G45.13.09 never promotes a complete executable inventory to host qualification',()=>{
 const checks=Object.fromEntries(['node','php','postgresClient','postgrest'].map(key=>[key,{available:true}]));
 const report=assessHostCapabilities({target:'synthetic-vps',checks});
 assert.deepEqual(report.missingPrerequisites,[]);
 assert.equal(report.compatibilityStatus,'not-qualified');
 assert.equal(report.hostAccessAuthorized,false);
 assert.equal(report.productionAccess,0);
 assert.equal(report.productionCredentialsRead,0);
 assert.equal(report.servicesStarted,0);
 assert.equal(report.migrationsExecuted,0);
});

test('G45.13.09 documents operational evidence that an executable probe cannot establish',()=>{
 const report=assessHostCapabilities({checks:{}});
 assert.match(report.reason,/TLS/);
 assert.match(report.reason,/backups/);
 assert.match(report.reason,/operational continuity/);
});
