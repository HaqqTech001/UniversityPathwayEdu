import test from 'node:test';
import assert from 'node:assert/strict';
import {notificationAudience,staffEmailAction} from '../src/notification-routing.js';

test('notification audience is derived correctly for guardian, staff and student queues',()=>{
 assert.equal(notificationAudience('guardian-verify:abc'),'guardian');
 assert.equal(notificationAudience('guardian-cbt:abc'),'guardian');
 assert.equal(notificationAudience('staff-email-application-payment-receipt:abc'),'staff');
 assert.equal(notificationAudience('exam:abc'),'student');
});

test('staff receipt notification links directly to the finance receipt with its application reference',()=>{
 const receiptId='123e4567-e89b-42d3-a456-426614174000';
 const action=staffEmailAction({
  key:'staff-email-application-payment-receipt:'+receiptId+':account',
  text:'Student: Ada Example\nApplication reference: UP-2027-001',
  adminAppUrl:'https://admin.example.com/'
 });
 assert.deepEqual(action,{
  actionUrl:'https://admin.example.com/#finance?kind=application&receiptId='+receiptId+'&reference=UP-2027-001',
  actionLabel:'Review payment receipt'
 });
});

test('staff receipt link uses the safe fallback admin origin when configuration is not HTTPS',()=>{
 const receiptId='123e4567-e89b-42d3-a456-426614174000';
 const action=staffEmailAction({key:'staff-email-application-payment-receipt:'+receiptId,text:'Application reference: UP-001',adminAppUrl:'http://admin.example.com'});
 assert.match(action.actionUrl,/^https:\/\/pathway-admin-portal\.onrender\.com\/#finance\?/);
 assert.match(action.actionUrl,/reference=UP-001/);
});

test('ordinary staff application notifications open the student review area',()=>{
 const action=staffEmailAction({key:'staff-email-application-status',text:'Application reference: UP-002',adminAppUrl:'https://admin.example.com'});
 assert.deepEqual(action,{actionUrl:'https://admin.example.com/#students?reference=UP-002',actionLabel:'Review application'});
});

test('unrelated staff notifications do not receive a misleading receipt action',()=>{
 assert.equal(staffEmailAction({key:'staff-email-general',text:'General update'}),null);
});
