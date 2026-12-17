import { ChangeDetectionStrategy, Component, ElementRef, OnDestroy, computed, inject, signal, viewChild } from '@angular/core';
import { Router } from '@angular/router';
import { generate, roleLabel, type Step, type VersionView } from '../core/api';
import { Session } from '../core/session';
import { AlertComponent } from '../shared/alert.component';
import { IconComponent } from '../shared/icon.component';
import { errorText } from '../shared/loading.component';
import { CHECKS, questionsFor, readFileText, type Question } from './forge-read';

// SRS FR-001.1: 20 to 5,000 characters.
const MIN = 20, MAX = 5000;

// SRS FR-001.6 starter templates. Keep the order: the Workflows page links to /new?example=N.
const EXAMPLES = [
  { title: 'Trade licence', icon: 'building', text: 'Trade licence: the applicant applies online with shop details, shop area and documents. '
    + 'The clerk checks the documents within 2 days; if incomplete, the application goes back to the applicant. '
    + 'The health inspector inspects the site within 3 days. If the shop is over 500 sq ft, the fire officer gives a Fire NOC within 5 days. '
    + 'The section officer approves the licence and fee within 2 days.' },
  { title: 'Certificate issue', icon: 'user', text: 'Birth certificate: the parent applies with the hospital record. The registrar clerk verifies the record within 1 day; '
    + 'if the record is missing, the application goes back to the parent. If the birth was registered more than 21 days late, the sub-registrar must approve within 3 days. '
    + 'The registrar issues the certificate within 1 day.' },
  { title: 'Building permission', icon: 'flame', text: 'Building permission: the architect applies with plans. The town planning clerk checks completeness within 2 days; '
    + 'incomplete plans are returned to the architect. The junior engineer inspects the site within 5 days. For buildings above 15 metres the fire officer reviews within 7 days. '
    + 'The city engineer approves within 3 days.' },
  { title: 'Grievance', icon: 'chat', text: 'Grievance: the citizen files a complaint with a category and photos. The ward clerk registers it within 1 day and sends it to the department; '
    + 'if details are missing, it goes back to the citizen. The field officer resolves it within 7 days. If the citizen is not satisfied, it is escalated to the deputy commissioner, '
    + 'who decides within 5 days.' },
];

const STAGES = ['Describe', 'Clarify', 'Forge', 'Review'] as const;
const WORK = ['Reading', 'Roles and steps', 'Forms', 'Rules', 'Checks'];
const COLORS = ['#7a5cff', '#2f7bf6', '#f08a24', '#e5508f', '#13a89e', '#22a35a', '#8a5a2b'];

type Row = { step: Step; num: number; color: string; branches: string[] };

/**
 * Forge a workflow (SRS UC-01): Describe → Clarify → Forge → Review.
 * Clarify asks about gaps found in the text (FR-001.3) or records the defaults when skipped (FR-001.4); Review is the
 * "Understood process" summary (FR-001.5), with the English reading next to Gujarati names (FR-009).
 */
@Component({
  standalone: true,
  selector: 'ff-new-workflow',
  imports: [AlertComponent, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .top { display: flex; align-items: center; justify-content: space-between; gap: 20px; flex-wrap: wrap; }
    .stepper { display: flex; align-items: center; list-style: none; margin: 0; padding: 0; }
    .stepper li { display: flex; align-items: center; gap: 10px; font: 600 14px var(--f-body); color: var(--dim); transition: color .3s; }
    .stepper li:not(:last-child)::after { content: ""; width: 44px; height: 2px; border-radius: 2px; margin: 0 14px; background: var(--line-2);
      background-image: linear-gradient(var(--ok), var(--ok)); background-repeat: no-repeat; background-size: 0 100%; transition: background-size .5s var(--ease); }
    .stepper li.done::after { background-size: 100% 100%; }
    .stepper .dot { width: 32px; height: 32px; border-radius: 50%; display: grid; place-items: center; font: 700 13px var(--f-display); flex: none;
      background: var(--panel); border: 1.5px solid var(--line-2); color: var(--dim); transition: all .35s var(--spring); }
    .stepper li.now { color: var(--text); }
    .stepper li.now .dot { background: var(--ink); border-color: var(--ink); color: var(--ink-text); box-shadow: 0 0 0 5px var(--panel-3); }
    .stepper li.done { color: var(--text); }
    .stepper li.done .dot { background: var(--ok); border-color: var(--ok); color: #fff; }

    .grid { display: grid; grid-template-columns: minmax(0, 1fr) 340px; gap: 20px; align-items: start; }
    @media (max-width: 1100px) { .grid { grid-template-columns: minmax(0, 1fr); } }

    /* Describe */
    .grid.desc { grid-template-columns: minmax(0, 1fr) 340px; align-items: stretch; }
    @media (max-width: 1100px) { .grid.desc { grid-template-columns: minmax(0, 1fr); } }
    .left { display: flex; flex-direction: column; gap: 24px; min-width: 0; }
    .write { padding: 0; position: relative; border-radius: 24px; transition: box-shadow .35s; display: flex; flex-direction: column; }
    .write::before { content: ""; position: absolute; inset: -1.5px; border-radius: inherit; padding: 1.5px; pointer-events: none; opacity: 0; transition: opacity .35s;
      background: linear-gradient(120deg, #f08a24, #e5508f 45%, #7a5cff);
      -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0); -webkit-mask-composite: xor; mask-composite: exclude; }
    .write:focus-within::before { opacity: 1; }
    .write:focus-within { box-shadow: 0 24px 60px -28px rgba(122, 92, 255, .45); }
    .wh { display: flex; align-items: center; gap: 12px; padding: 18px 20px 6px; }
    .ai { width: 40px; height: 40px; border-radius: 13px; display: grid; place-items: center; color: #fff; flex: none;
      background: linear-gradient(135deg, #f08a24, #e5508f 55%, #7a5cff); box-shadow: 0 8px 20px -8px rgba(229, 80, 143, .6); }
    .wh h2 { font: 600 17px var(--f-display); margin: 0; }
    .wh .segmented { margin-left: auto; }
    textarea { display: block; flex: 1; width: 100%; min-height: 240px; resize: none; border: 0; outline: none; background: transparent; color: var(--text);
      padding: 14px 22px 18px; font: 400 15.5px/1.75 var(--f-body); }
    textarea::placeholder { color: var(--dim); }
    .wf { display: flex; align-items: center; gap: 10px; padding: 12px 14px 14px 16px; flex-wrap: wrap; }
    .count { font-size: 12.5px; color: var(--dim); font-variant-numeric: tabular-nums; }
    .count.bad { color: var(--bad); font-weight: 600; }
    .file { display: inline-flex; align-items: center; gap: 6px; height: 34px; padding: 0 12px; border-radius: 99px; background: var(--panel-2); border: 1px solid var(--line); font-size: 12.5px; max-width: 240px; }
    .file b { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500; }
    .file button { border: 0; background: none; color: var(--dim); cursor: pointer; display: grid; padding: 0; }
    .push { margin-left: auto; display: flex; align-items: center; gap: 14px; }
    .drop { position: absolute; inset: 8px; border-radius: 18px; border: 2px dashed #7a5cff; background: color-mix(in srgb, var(--panel) 90%, #7a5cff);
      display: grid; place-items: center; text-align: center; font: 600 15px var(--f-display); z-index: 3; pointer-events: none; }
    .drop ff-icon { display: block; margin: 0 auto 8px; color: #7a5cff; }
    .err { color: var(--bad); font-size: 12.5px; }

    .sec-h { font: 600 15px var(--f-display); margin: 0 0 12px; }
    .tpls { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 14px; }
    @media (max-width: 900px) { .tpls { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
    .tpl { display: flex; align-items: center; gap: 12px; padding: 14px; min-height: 70px; border-radius: 16px; border: 1px solid var(--line); background: var(--panel);
      text-align: left; cursor: pointer; color: var(--text); transition: border-color .2s, background-color .2s; }
    .tpl:hover { border-color: var(--line-2); background: var(--panel-2); }
    .tpl:focus-visible { outline: 2px solid var(--text); outline-offset: 2px; }
    .tpl.on { border-color: var(--text); background: var(--panel); }
    .tpl .ic { width: 40px; height: 40px; border-radius: 12px; display: grid; place-items: center; flex: none;
      color: var(--c); background: color-mix(in srgb, var(--c) 12%, var(--panel)); }
    .tpl b { font: 600 14px/1.3 var(--f-display); flex: 1; min-width: 0; }
    .tpl .go { width: 28px; height: 28px; border-radius: 50%; display: grid; place-items: center; flex: none; color: var(--dim); transition: transform .25s var(--ease), color .2s, background .2s; }
    .tpl:hover .go { color: var(--text); transform: translateX(3px); }
    .tpl.on .go { background: var(--text); color: var(--panel); transform: none; }

    .side { display: flex; flex-direction: column; gap: 20px; }
    .side h3 { font: 600 14px var(--f-display); margin: 0 0 12px; }
    .check { height: 100%; display: flex; flex-direction: column; border-radius: 24px; }
    .ch-h { display: flex; align-items: center; gap: 14px; margin-bottom: 16px; }
    .ch-h h3 { margin: 0; font: 600 15px var(--f-display); }
    .ring { position: relative; width: 52px; height: 52px; margin-left: auto; flex: none; }
    .ring svg { width: 100%; height: 100%; transform: rotate(-90deg); }
    .ring circle { fill: none; stroke-width: 5; }
    .ring .bg { stroke: var(--panel-3); }
    .ring .fg { stroke: url(#ff-ring); stroke-linecap: round; transition: stroke-dashoffset .6s var(--ease); }
    .ring b { position: absolute; inset: 0; display: grid; place-items: center; font: 700 13px var(--f-display); }
    .chk { list-style: none; margin: 0 0 18px; padding: 0; display: flex; flex-direction: column; }
    .chk li { display: flex; align-items: center; gap: 12px; padding: 11px 0; font-size: 14px; color: var(--muted); transition: color .3s; }
    .chk li + li { border-top: 1px dashed var(--line); }
    .chk .t { width: 36px; height: 36px; border-radius: 12px; display: grid; place-items: center; background: var(--panel-2); color: var(--dim); flex: none; transition: all .35s var(--spring); }
    .chk .ok { margin-left: auto; width: 22px; height: 22px; border-radius: 50%; display: grid; place-items: center; border: 1.5px solid var(--line-2); flex: none; transition: all .35s var(--spring); }
    .chk li.on { color: var(--text); font-weight: 500; }
    .chk li.on .t { background: var(--ok-bg); color: var(--ok); }
    .chk li.on .ok { border-color: var(--ok); background: var(--ok); color: #fff; }
    .ready { margin-top: auto; display: flex; align-items: center; justify-content: center; gap: 8px; height: 38px; border-radius: 12px; font: 600 13px var(--f-body);
      background: var(--panel-2); color: var(--muted); transition: all .35s; }
    .ready.on { background: var(--ok-bg); color: var(--ok); }

    /* Clarify */
    .qs { display: flex; flex-direction: column; gap: 12px; }
    .q { padding: 16px 18px; border-radius: 16px; border: 1px solid var(--line); background: var(--panel); transition: border-color .3s, box-shadow .3s; }
    .q.ans { border-color: color-mix(in srgb, var(--ok) 45%, var(--line)); }
    .qh { display: flex; align-items: center; gap: 12px; font: 600 14.5px var(--f-display); }
    .qn { width: 28px; height: 28px; border-radius: 9px; display: grid; place-items: center; background: var(--panel-2); border: 1px solid var(--line-2); font-size: 12px; flex: none; }
    .q.ans .qn { background: var(--ok); border-color: var(--ok); color: #fff; }
    .qb { display: flex; flex-wrap: wrap; gap: 8px; margin: 12px 0 0 40px; }
    .chip { height: 34px; padding: 0 14px; border-radius: 99px; border: 1px solid var(--line-2); background: var(--panel); color: var(--text); font: 500 13px var(--f-body); cursor: pointer; transition: all .2s; }
    .chip:hover { border-color: var(--text); }
    .chip[aria-pressed="true"] { background: var(--ink); border-color: var(--ink); color: var(--ink-text); }
    .own { flex: 1 1 200px; height: 34px; padding: 0 14px; border-radius: 99px; border: 1px solid var(--line-2); background: var(--panel); color: var(--text); font: 13px var(--f-body); outline: none; }
    .own:focus { border-color: var(--text); }
    .acts { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
    .acts .push { margin-left: auto; }
    .why { font-size: 13px; color: var(--muted); display: flex; gap: 8px; align-items: flex-start; }

    /* Forge */
    .forge { display: flex; flex-direction: column; align-items: center; text-align: center; padding: 48px 40px 44px; border-radius: 24px; }
    .forge .forge-orb { margin: 0; }
    .forge h2 { font: 600 22px var(--f-display); margin: 26px 0 36px; }
    .track { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); width: 100%; max-width: 760px; }
    .track li { position: relative; display: flex; flex-direction: column; align-items: center; gap: 12px; font-size: 13.5px; color: var(--dim); transition: color .35s; }
    .track li::before { content: ""; position: absolute; top: 17px; right: 50%; width: 100%; height: 2px; background: var(--line-2); z-index: 0;
      background-image: linear-gradient(90deg, var(--ok), var(--ok)); background-repeat: no-repeat; background-size: 0 100%; transition: background-size .6s var(--ease); }
    .track li:first-child::before { display: none; }
    .track li.done::before, .track li.now::before { background-size: 100% 100%; }
    .track i { position: relative; z-index: 1; width: 36px; height: 36px; border-radius: 50%; display: grid; place-items: center; font: 700 13px var(--f-display); font-style: normal;
      background: var(--panel); border: 2px solid var(--line-2); color: var(--dim); transition: all .4s var(--spring); }
    .track li.now { color: var(--text); font-weight: 600; }
    .track li.now i { border-color: transparent; background: var(--panel); box-shadow: 0 0 0 6px var(--panel-3); }
    .track li.now i::after { content: ""; position: absolute; inset: -2px; border-radius: 50%; border: 2px solid transparent;
      border-top-color: #7a5cff; border-right-color: #e5508f; animation: spin .8s linear infinite; }
    .track li.done { color: var(--text); }
    .track li.done i { background: var(--ok); border-color: var(--ok); color: #fff; transform: scale(1.04); }
    @keyframes spin { to { transform: rotate(360deg); } }
    @media (max-width: 640px) { .forge { padding: 32px 16px; } .track li span { display: none; } .track li.now span { display: block; position: absolute; top: 48px; white-space: nowrap; } .track { padding-bottom: 28px; } }

    /* Review */
    .rh { display: flex; align-items: center; gap: 16px; flex-wrap: wrap; }
    .rh-ic { width: 52px; height: 52px; border-radius: 16px; display: grid; place-items: center; color: #fff; background: linear-gradient(135deg, #f08a24, #e5508f 55%, #7a5cff); flex: none; }
    .rh h2 { font: 600 20px var(--f-display); margin: 0; }
    .rh .gu { font-size: 13px; color: var(--muted); }
    .stats { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 12px; margin-top: 18px; }
    .stat { padding: 12px 14px; border-radius: 14px; background: var(--panel-2); border: 1px solid var(--line); }
    .stat b { display: block; font: 700 20px var(--f-display); }
    .stat span { font-size: 12px; color: var(--muted); }
    .stat.ok b { color: var(--ok); } .stat.bad b { color: var(--bad); }
    @media (max-width: 760px) { .stats { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
    .list { list-style: none; margin: 0; padding: 0; position: relative; }
    .list::before { content: ""; position: absolute; left: 17px; top: 20px; bottom: 20px; width: 2px; background: var(--line); }
    .list li { position: relative; display: flex; align-items: center; gap: 14px; padding: 10px 0; animation: rise .5s var(--spring) both; animation-delay: calc(var(--i) * 60ms); }
    @keyframes rise { from { opacity: 0; transform: translateY(8px); } }
    .num { width: 36px; height: 36px; border-radius: 11px; display: grid; place-items: center; color: #fff; font: 700 13px var(--f-display); flex: none; position: relative; }
    .num.dec { background: #fff3d6; color: #c98a06; border: 1px solid #ffe2a3; }
    .num.auto { background: var(--panel-2); color: var(--muted); border: 1px dashed var(--line-2); }
    .li-b { min-width: 0; flex: 1; }
    .li-b b { display: block; font-size: 14px; font-weight: 600; }
    .li-b small { font-size: 12.5px; color: var(--muted); }
    .br { display: flex; gap: 6px; flex-wrap: wrap; margin-top: 4px; }
    .br span { font-size: 11.5px; padding: 2px 9px; border-radius: 99px; background: var(--panel-2); border: 1px solid var(--line); color: var(--muted); }
    .who { display: inline-flex; align-items: center; gap: 6px; font-size: 12.5px; color: var(--muted); white-space: nowrap; }
    .who i { width: 8px; height: 8px; border-radius: 3px; }
    .sla { font-size: 12px; font-weight: 600; color: #c2600f; background: #fff3e8; border: 1px solid #ffd2ad; padding: 2px 8px; border-radius: 99px; white-space: nowrap; }
    :host-context(html[data-theme=dark]) .sla { background: rgba(240,138,36,.14); border-color: rgba(240,138,36,.3); color: #ffb26b; }
    :host-context(html[data-theme=dark]) .num.dec { background: rgba(240,170,36,.14); border-color: rgba(240,170,36,.3); }
    .note { display: flex; gap: 10px; align-items: flex-start; font-size: 13px; padding: 8px 0; }
    .note ff-icon { color: #c98a06; margin-top: 2px; flex: none; }
    .note.mine ff-icon { color: var(--ok); }
    .sticky-acts { position: sticky; bottom: 16px; z-index: 5; display: flex; gap: 10px; justify-content: flex-end; padding: 12px; border-radius: 18px;
      background: color-mix(in srgb, var(--panel) 85%, transparent); backdrop-filter: blur(12px); border: 1px solid var(--line); box-shadow: var(--shadow-l); }
    @media (max-width: 640px) { .stepper li b { display: none; } .stepper li:not(:last-child)::after { width: 18px; margin: 0 8px; } .sticky-acts .btn { flex: 1; justify-content: center; } }
  `,
  template: `
    @if (!session.loaded()) {
      <span></span>
    } @else if (!session.isOwner()) {
      <ff-alert kind="info" title="Only process owners can create workflows">Ask your administrator for the Process Owner role.</ff-alert>
    } @else {
      <div class="stack" style="--gap:20px">
        <div class="top reveal">
          <h1 class="h1">Forge a workflow</h1>
          <ol class="stepper" aria-label="Progress">
            @for (s of stages; track s; let i = $index) {
              <li [class.now]="i === at()" [class.done]="i < at()" [attr.aria-current]="i === at() ? 'step' : null">
                <span class="dot" aria-hidden="true">@if (i < at()) { <ff-icon name="check" [size]="14" /> } @else { {{ i + 1 }} }</span><b>{{ s }}</b>
              </li>
            }
          </ol>
        </div>

        @if (error()) { <ff-alert kind="error" title="The workflow couldn't be drafted">{{ error() }}</ff-alert> }
        @if (fileNote(); as n) { <ff-alert [kind]="n.bad ? 'error' : 'warning'" [title]="n.bad ? 'File not read' : 'Check the uploaded text'">{{ n.text }}</ff-alert> }

        @switch (stage()) {
          @case ('Describe') {
            <div class="grid desc">
                <form class="card write reveal" style="--i:1" (submit)="next($event)" novalidate
                  (dragover)="drag($event, true)" (dragleave)="drag($event, false)" (drop)="drop($event)">
                  <div class="wh">
                    <span class="ai"><ff-icon name="sparkle" [size]="19" /></span>
                    <h2>Describe the process</h2>
                    <div class="segmented" role="group" aria-label="Language of your description">
                      <button type="button" [attr.aria-pressed]="language() === 'en'" (click)="language.set('en')">English</button>
                      <button type="button" lang="gu" [attr.aria-pressed]="language() === 'gu'" (click)="language.set('gu')">ગુજરાતી</button>
                    </div>
                  </div>
                  <textarea #box aria-label="Process description" [value]="text()" (input)="text.set($any($event.target).value)" [attr.maxlength]="max"
                    [attr.lang]="language() === 'gu' ? 'gu' : null" [attr.aria-invalid]="!!tooShort()"
                    placeholder="Who applies, who checks, time limits, and what happens when something is missing…"></textarea>
                  <div class="wf">
                    <input #picker type="file" accept=".docx,.txt,.md" hidden (change)="pick($event)" />
                    @if (fileName(); as f) {
                      <span class="file"><ff-icon name="steps" [size]="13" /><b>{{ f }}</b><button type="button" aria-label="Remove file" (click)="clearFile()"><ff-icon name="close" [size]="12" /></button></span>
                    } @else {
                      <button type="button" class="btn btn-ghost btn-sm" (click)="picker.click()"><ff-icon name="download" [size]="15" style="transform:rotate(180deg)" />Upload .docx / .txt</button>
                    }
                    @if (tooShort()) { <span class="err" role="alert">{{ tooShort() }}</span> }
                    <div class="push">
                      <span class="count" [class.bad]="len() > max">{{ len() }} / 5,000</span>
                      <button type="submit" class="btn btn-primary">Continue<ff-icon class="nudge" name="arrow" /></button>
                    </div>
                  </div>
                  @if (dragging()) { <div class="drop"><div><ff-icon name="download" [size]="26" />Drop a .docx or .txt file</div></div> }
                </form>


              <aside class="reveal" style="--i:2">
                <section class="card card-pad check">
                  <div class="ch-h">
                    <h3>Checklist</h3>
                    <div class="ring" role="img" [attr.aria-label]="covered() + ' of 5 covered'">
                      <svg viewBox="0 0 52 52" aria-hidden="true">
                        <defs><linearGradient id="ff-ring" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f08a24" /><stop offset=".5" stop-color="#e5508f" /><stop offset="1" stop-color="#7a5cff" /></linearGradient></defs>
                        <circle class="bg" cx="26" cy="26" r="22" />
                        <circle class="fg" cx="26" cy="26" r="22" stroke-dasharray="138.2" [attr.stroke-dashoffset]="138.2 - covered() * 27.64" />
                      </svg>
                      <b>{{ covered() }}/5</b>
                    </div>
                  </div>
                  <ul class="chk">
                    @for (c of checks(); track c.id) {
                      <li [class.on]="c.on"><span class="t"><ff-icon [name]="c.icon" [size]="16" /></span>{{ c.label }}
                        <span class="ok">@if (c.on) { <ff-icon name="check" [size]="11" /> }</span></li>
                    }
                  </ul>
                  <div class="ready" [class.on]="covered() === 5">@if (covered() === 5) { <ff-icon name="check" [size]="14" />Ready to forge } @else { {{ 5 - covered() }} more to cover }</div>
                </section>
              </aside>
            </div>
            <section class="reveal" style="--i:3" aria-labelledby="tpl-h">
              <h2 id="tpl-h" class="sec-h">Start from a template</h2>
              <div class="tpls">
                @for (x of examples; track x.title; let i = $index) {
                  <button type="button" class="tpl" [class.on]="text() === x.text" [attr.aria-pressed]="text() === x.text" [style.--c]="colors[i]" (click)="use(x.text)">
                    <span class="ic"><ff-icon [name]="x.icon" [size]="18" /></span>
                    <b>{{ x.title }}</b>
                    <span class="go" aria-hidden="true"><ff-icon [name]="text() === x.text ? 'check' : 'arrow'" [size]="14" /></span>
                  </button>
                }
              </div>
            </section>
          }

          @case ('Clarify') {
            <div class="grid">
              <section class="card card-pad stack reveal" style="--i:1;--gap:16px" aria-labelledby="q-title">
                <h2 id="q-title" class="h3">{{ questions().length === 1 ? 'One question' : questions().length + ' questions' }} before forging</h2>
                <div class="qs">
                  @for (q of questions(); track q.id; let i = $index) {
                    <div class="q" [class.ans]="!!answers()[q.id]">
                      <div class="qh"><span class="qn">@if (answers()[q.id]) { <ff-icon name="check" [size]="13" /> } @else { {{ i + 1 }} }</span>{{ q.text }}</div>
                      <div class="qb">
                        @for (c of q.chips; track c) {
                          <button type="button" class="chip" [attr.aria-pressed]="answers()[q.id] === c" (click)="answer(q, c)">{{ c }}</button>
                        }
                        <input class="own" [attr.aria-label]="q.text" placeholder="Or type your answer" maxlength="120"
                          [value]="ownAnswer(q)" (input)="answer(q, $any($event.target).value)" />
                      </div>
                    </div>
                  }
                </div>
                <div class="acts">
                  <button type="button" class="btn btn-ghost" (click)="go(0)"><ff-icon name="back" [size]="15" />Back</button>
                  <div class="push acts">
                    <button type="button" class="btn btn-ghost" (click)="forge(true)">Skip, let AI assume</button>
                    <button type="button" class="btn btn-primary" (click)="forge(false)"><ff-icon name="sparkle" />Forge workflow</button>
                  </div>
                </div>
              </section>
              <aside class="side reveal" style="--i:2">
                <section class="card card-pad">
                  <h3>If you skip</h3>
                  @for (q of questions(); track q.id) { <p class="note"><ff-icon name="info" [size]="15" />{{ q.assume }}</p> }
                </section>
              </aside>
            </div>
          }

          @case ('Forge') {
            <section class="card forge reveal" role="status" aria-live="polite">
              <div class="forge-orb"><span></span></div>
              <h2>Forging your workflow</h2>
              <ol class="track" aria-label="Progress">
                @for (w of work; track w; let i = $index) {
                  <li [class.now]="i === tick()" [class.done]="i < tick()" [attr.aria-current]="i === tick() ? 'step' : null">
                    <i aria-hidden="true">@if (i < tick()) { <ff-icon name="check" [size]="15" /> } @else if (i > tick()) { {{ i + 1 }} }</i><span>{{ w }}</span>
                  </li>
                }
              </ol>
            </section>
          }

          @case ('Review') {
            @if (result(); as v) {
              <section class="card card-pad reveal" style="--i:1">
                <div class="rh">
                  <span class="rh-ic"><ff-icon name="sparkle" [size]="22" /></span>
                  <div style="min-width:0">
                    <h2>{{ v.processName }}</h2>
                    @if (v.model.name_gu) { <span class="gu" lang="gu">{{ v.model.name_gu }}</span> }
                  </div>
                  <span class="v-chip" style="margin-left:auto">v{{ v.version }} · Draft</span>
                </div>
                <div class="stats">
                  <div class="stat"><b>{{ counts().steps }}</b><span>Working steps</span></div>
                  <div class="stat"><b>{{ counts().decisions }}</b><span>Decisions</span></div>
                  <div class="stat"><b>{{ counts().roles }}</b><span>Roles</span></div>
                  <div class="stat"><b>{{ counts().days }}</b><span>Days at most</span></div>
                  <div class="stat" [class.ok]="!counts().errors" [class.bad]="counts().errors"><b>{{ counts().errors ? counts().errors : '✓' }}</b><span>{{ counts().errors ? 'Checks to fix' : 'Checks passed' }}</span></div>
                </div>
              </section>

              <div class="grid">
                <section class="card card-pad reveal" style="--i:2" aria-labelledby="u-title">
                  <h2 id="u-title" class="h3" style="margin-bottom:8px">Understood process</h2>
                  <ol class="list">
                    @for (r of rows(); track r.step.id; let i = $index) {
                      <li [style.--i]="i">
                        @if (r.step.type === 'decision') { <span class="num dec"><ff-icon name="flows" [size]="15" /></span> }
                        @else if (r.step.type === 'serviceTask') { <span class="num auto">{{ r.num }}</span> }
                        @else { <span class="num" [style.background]="r.color">{{ r.num }}</span> }
                        <div class="li-b">
                          <b [attr.lang]="gu() ? 'gu' : null">{{ gu() && r.step.name_gu ? r.step.name_gu : r.step.name_en }}</b>
                          @if (gu() && r.step.name_gu) { <small>{{ r.step.name_en }}</small> }
                          @if (r.branches.length) { <div class="br">@for (b of r.branches; track b) { <span>{{ b }}</span> }</div> }
                        </div>
                        @if (r.step.type === 'userTask') { <span class="who"><i [style.background]="r.color"></i>{{ label(r.step.role) }}</span> }
                        @if (r.step.type === 'serviceTask') { <span class="who">Automatic</span> }
                        @if (r.step.sla_days) { <span class="sla">{{ r.step.sla_days }} {{ r.step.sla_days === 1 ? 'day' : 'days' }}</span> }
                      </li>
                    }
                  </ol>
                </section>
                <aside class="side reveal" style="--i:3">
                  @if (assumed().length) {
                    <section class="card card-pad">
                      <h3>Assumptions made</h3>
                      @for (a of assumed(); track a) { <p class="note"><ff-icon name="info" [size]="15" />{{ a }}</p> }
                    </section>
                  }
                  @if (given().length) {
                    <section class="card card-pad">
                      <h3>Your answers</h3>
                      @for (a of given(); track a) { <p class="note mine"><ff-icon name="check" [size]="15" />{{ a }}</p> }
                    </section>
                  }
                  @if (v.notes.length) {
                    <section class="card card-pad">
                      <h3>Notes from the AI</h3>
                      @for (n of v.notes; track n) { <p class="note"><ff-icon name="ai" [size]="15" />{{ n }}</p> }
                    </section>
                  }
                </aside>
              </div>

              <div class="sticky-acts reveal" style="--i:4">
                <button type="button" class="btn btn-ghost" (click)="go(0)"><ff-icon name="edit" [size]="15" />Edit description</button>
                <button type="button" class="btn btn-primary" (click)="open(v)">Looks right, open studio<ff-icon class="nudge" name="arrow" /></button>
              </div>
            }
          }
        }
      </div>
    }
  `,
})
export class NewWorkflowComponent implements OnDestroy {
  protected readonly session = inject(Session);
  private readonly router = inject(Router);
  protected readonly max = MAX;
  protected readonly examples = EXAMPLES;
  protected readonly colors = COLORS.slice(0, 4);
  protected readonly stages = STAGES;
  protected readonly work = WORK;
  protected readonly label = roleLabel;

  protected readonly stage = signal<(typeof STAGES)[number]>('Describe');
  protected readonly at = computed(() => STAGES.indexOf(this.stage()));
  protected readonly text = signal('');
  protected readonly language = signal<'en' | 'gu'>('en');
  protected readonly fileName = signal<string | null>(null);
  protected readonly dragging = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly fileNote = signal<{ text: string; bad: boolean } | null>(null);
  private readonly touched = signal(false);
  protected readonly len = computed(() => this.text().trim().length);
  protected readonly tooShort = computed(() => !this.touched() ? null
    : this.len() < MIN ? `Write at least ${MIN} characters.` : this.len() > MAX ? 'Keep it under 5,000 characters.' : null);
  protected readonly checks = computed(() => CHECKS.map((c) => ({ ...c, on: c.test(this.text()) })));
  protected readonly covered = computed(() => this.checks().filter((c) => c.on).length);

  protected readonly questions = signal<Question[]>([]);
  protected readonly answers = signal<Record<string, string>>({});
  protected readonly assumed = signal<string[]>([]);
  protected readonly given = signal<string[]>([]);
  protected readonly tick = signal(0);
  protected readonly result = signal<VersionView | null>(null);
  protected readonly gu = computed(() => this.language() === 'gu');
  private readonly box = viewChild<ElementRef<HTMLTextAreaElement>>('box');
  private timer: ReturnType<typeof setInterval> | undefined;

  /** Steps in reading order: follow the flows from the start, branch by branch. */
  protected readonly rows = computed<Row[]>(() => {
    const m = this.result()?.model;
    if (!m) return [];
    const byId = new Map(m.steps.map((s) => [s.id, s]));
    const seen = new Set<string>(), order: Step[] = [];
    const queue = m.steps.filter((s) => s.type === 'start').map((s) => s.id);
    while (queue.length) {
      const id = queue.shift()!;
      if (seen.has(id)) continue;
      seen.add(id);
      const s = byId.get(id);
      if (s) order.push(s);
      m.flows.filter((f) => f.source === id).forEach((f) => queue.push(f.target));
    }
    m.steps.forEach((s) => { if (!seen.has(s.id)) order.push(s); });
    const roles: string[] = [];
    let n = 0;
    return order.filter((s) => s.type !== 'start' && s.type !== 'end').map((s) => {
      if (s.role && !roles.includes(s.role)) roles.push(s.role);
      const branches = s.type === 'decision'
        ? m.flows.filter((f) => f.source === s.id).map((f) => `${f.label || 'Else'} → ${byId.get(f.target)?.name_en ?? f.target}`) : [];
      return { step: s, num: s.type === 'decision' ? 0 : ++n, color: COLORS[Math.max(0, roles.indexOf(s.role ?? '')) % COLORS.length], branches };
    });
  });
  protected readonly counts = computed(() => {
    const v = this.result(), steps = v?.model.steps ?? [];
    return {
      steps: steps.filter((s) => s.type === 'userTask' || s.type === 'serviceTask').length,
      decisions: steps.filter((s) => s.type === 'decision').length,
      roles: new Set(steps.map((s) => s.role).filter(Boolean)).size,
      days: steps.reduce((a, s) => a + (s.sla_days ?? 0), 0),
      errors: (v?.issues ?? []).filter((i) => i.severity === 'ERROR').length,
    };
  });

  constructor() {
    const raw = new URLSearchParams(location.hash.split('?')[1] ?? '').get('example');
    const n = raw === null ? NaN : Number(raw);
    if (Number.isInteger(n) && EXAMPLES[n]) this.text.set(EXAMPLES[n].text);
  }

  protected go(i: number) { this.stage.set(STAGES[i]); this.error.set(null); this.fileNote.set(null); window.scrollTo({ top: 0, behavior: 'smooth' }); }

  protected use(t: string) {
    this.text.set(t); this.language.set('en'); this.fileName.set(null);
    queueMicrotask(() => this.box()?.nativeElement.focus());
  }

  // Upload (FR-001.1): the text lands in the editor so the owner can check it.
  protected drag(e: DragEvent, on: boolean) { e.preventDefault(); this.dragging.set(on); }
  protected drop(e: DragEvent) { e.preventDefault(); this.dragging.set(false); const f = e.dataTransfer?.files[0]; if (f) void this.load(f); }
  protected pick(e: Event) { const i = e.target as HTMLInputElement; const f = i.files?.[0]; if (f) void this.load(f); i.value = ''; }
  protected clearFile() { this.fileName.set(null); this.text.set(''); this.fileNote.set(null); }
  private async load(f: File) {
    this.error.set(null); this.fileNote.set(null);
    if (f.size > 5_000_000) { this.fileNote.set({ text: 'That file is over 5 MB.', bad: true }); return; }
    try {
      const t = await readFileText(f);
      if (!t) throw new Error('That file has no text in it.');
      this.text.set(t.slice(0, MAX));
      this.fileName.set(f.name);
      if (/[઀-૿]/.test(t)) this.language.set('gu');
      if (t.length > MAX) this.fileNote.set({ text: 'It was longer than 5,000 characters, so the end was cut.', bad: false });
    } catch (err) {
      this.fileNote.set({ text: err instanceof Error ? err.message : 'Upload a .docx or .txt file.', bad: true });
    }
  }

  protected next(e: Event) {
    e.preventDefault();
    this.touched.set(true);
    if (this.tooShort()) { this.box()?.nativeElement.focus(); return; }
    this.questions.set(questionsFor(this.text()));
    this.answers.set({});
    if (this.questions().length) this.go(1);
    else void this.forge(false);
  }

  protected answer(q: Question, a: string) { this.answers.update((x) => ({ ...x, [q.id]: a })); }
  protected ownAnswer(q: Question) { const a = this.answers()[q.id] ?? ''; return q.chips.includes(a) ? '' : a; }

  /** Answers become sentences added to the description; skipped questions use the documented default (FR-001.4). */
  protected async forge(skipAll: boolean) {
    const given: string[] = [], assumed: string[] = [];
    for (const q of this.questions()) {
      const a = skipAll ? '' : (this.answers()[q.id] ?? '').trim();
      if (a) given.push(q.answer(a)); else assumed.push(q.assume);
    }
    this.given.set(given); this.assumed.set(assumed);
    const extra = [...given, ...assumed];
    const description = (this.text().trim() + (extra.length ? '\n\n' + extra.join(' ') : '')).slice(0, 8000);

    this.go(2);
    this.tick.set(0);
    this.timer = setInterval(() => this.tick.update((t) => Math.min(t + 1, WORK.length - 1)), 1400);
    try {
      const v = await generate(description, this.language());
      clearInterval(this.timer);
      this.tick.set(WORK.length);
      await new Promise((r) => setTimeout(r, 500));
      this.result.set(v);
      this.go(3);
    } catch (err) {
      this.go(this.questions().length ? 1 : 0);
      this.error.set(errorText(err, 'Something went wrong. Your text is kept; try again.'));
    } finally {
      clearInterval(this.timer);
    }
  }

  protected async open(v: VersionView) {
    this.session.created.set(v);
    await this.router.navigate(['/w', v.processKey]);
    this.session.show({ title: `${v.processName} forged`, text: `Version ${v.version}. Next: run a test.` });
  }

  ngOnDestroy() { clearInterval(this.timer); }
}
