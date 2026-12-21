"""Takes the user-manual screenshots from a running copy of the app filled with the demo school.

usage (from the project folder):
  bash scripts/usability/prepare-session.sh
  DB_CONNECTION=sqlite DB_DATABASE=<repo>/storage/app/usability/session.sqlite SESSION_DRIVER=file CACHE_STORE=file php artisan serve --port=8011
  python docs/user-manual/src/capture.py
"""
import pathlib
import re

from playwright.sync_api import sync_playwright

B = 'http://127.0.0.1:8011'
OUT = pathlib.Path(__file__).resolve().parent.parent / 'images'
OUT.mkdir(exist_ok=True)
PHONE = {'width': 390, 'height': 844}
DESK = {'width': 1366, 'height': 820}
HERE = pathlib.Path(__file__).resolve().parent


def ctx_for(b, size):
    phone = size == PHONE
    return b.new_context(viewport=size, is_mobile=phone, has_touch=phone, device_scale_factor=2 if phone else 1.25)


def login(b, email, size=PHONE):
    c = ctx_for(b, size)
    p = c.new_page()
    p.set_default_timeout(90000)
    p.goto(B + '/login')
    p.fill('#phone', email); p.fill('#password', 'password')
    p.get_by_role('button', name=re.compile('log in', re.I)).click()
    p.wait_for_url(lambda u: '/login' not in u)
    settle(p)
    return p


def settle(p, ms=700):
    try:
        p.wait_for_load_state('networkidle', timeout=15000)
    except Exception:
        pass
    p.wait_for_timeout(ms)


def shot(p, name, full=False):
    p.screenshot(path=str(OUT / f'{name}.png'), full_page=full)
    print('saved', name)


def go(p, path, name, full=False, wait=None):
    p.goto(B + path)
    if wait:
        p.wait_for_selector(wait)
    settle(p)
    shot(p, name, full)


with sync_playwright() as pw:
    b = pw.chromium.launch()

    # ---------------------------------------------------------------- sign in (no account)
    c = ctx_for(b, PHONE); p = c.new_page(); p.goto(B + '/login'); settle(p)
    shot(p, '01_login'); c.close()

    # ---------------------------------------------------------------- owner (desktop): school news first, so families have something to read
    o = login(b, 'owner@demo.test', DESK)
    shot(o, '50_owner_home')
    o.goto(B + '/chat'); o.wait_for_selector('[data-testid=chat-list]'); settle(o)
    o.locator('[data-testid^=chat-row-]').filter(has=o.get_by_text('Parents', exact=True)).first.click()
    o.wait_for_selector('[data-testid=chat-input]')
    for msg in ['Good morning families! School is closed on Friday for the public holiday.', 'Parent–teacher meetings start next Monday at 2:00 PM. See you there!']:
        o.fill('[data-testid=chat-input]', msg); o.click('[data-testid=chat-send]'); o.wait_for_timeout(900)
    settle(o); shot(o, '52_owner_chat_desktop')
    go(o, '/settings/appearance', '53_owner_appearance', wait='[data-testid=appearance-save]')
    o.goto(B + '/settings/school'); settle(o)
    card = o.get_by_text(re.compile('largest file', re.I)).first
    if card.count():
        card.scroll_into_view_if_needed(); o.wait_for_timeout(400)
    shot(o, '54_owner_chat_limit')
    go(o, '/audit-log', '55_owner_activity')
    go(o, '/staff', '56_owner_staff')
    go(o, '/reports', '57_owner_reports')
    o.context.close()

    # ---------------------------------------------------------------- teacher (phone)
    t = login(b, 'teacher3@demo.test')
    shot(t, '30_teacher_home')
    t.goto(B + '/attendance'); settle(t); shot(t, '31_teacher_attendance_pick')
    first_class = t.locator('main a[href*="/attendance/"]').first
    if first_class.count():
        first_class.click(); settle(t, 1200); shot(t, '32_teacher_attendance_take')
        t.get_by_role('button', name=re.compile('Mark everyone present', re.I)).click()
        t.wait_for_timeout(700); shot(t, '33_teacher_attendance_marking')
    go(t, '/marks', '34_teacher_marks')
    t.goto(B + '/chat'); t.wait_for_selector('[data-testid=chat-list]'); settle(t)
    t.locator('[data-testid^=chat-row-]').filter(has_text='— parents').first.click()
    t.wait_for_selector('[data-testid=chat-input]')
    t.fill('[data-testid=chat-input]', 'Homework for tomorrow: Maths page 12, questions 1 to 5. 📚'); t.click('[data-testid=chat-send]')
    t.wait_for_timeout(800)
    t.set_input_files('[data-testid=chat-media-input]', str(HERE / 'sample_board.png')); t.wait_for_timeout(2500)
    settle(t); shot(t, '35_teacher_class_group')
    t.click('[data-testid=chat-header]'); t.wait_for_selector('[data-testid=chat-group-info]'); t.wait_for_timeout(500)
    shot(t, '36_teacher_group_info')
    t.context.close()

    # ---------------------------------------------------------------- parent (phone)
    p = login(b, 'parent@demo.test')
    shot(p, '10_parent_home')
    p.locator('header button').last.click(); p.wait_for_timeout(500)
    shot(p, '11_profile_menu'); p.keyboard.press('Escape')
    go(p, '/my/attendance', '12_parent_attendance')
    go(p, '/my/payments', '13_parent_fees')
    go(p, '/my/report-cards', '14_parent_report_cards')
    go(p, '/my/results', '15_parent_results')
    go(p, '/my/homework', '16_parent_homework')
    p.goto(B + '/chat'); p.wait_for_selector('[data-testid=chat-list]'); settle(p)
    shot(p, '20_chat_list')
    p.locator('[data-testid^=chat-row-]').filter(has=p.get_by_text('Parents', exact=True)).first.click()
    p.wait_for_selector('[data-testid=chat-readonly]'); settle(p); shot(p, '21_chat_parents_channel')
    p.goto(B + '/chat'); p.wait_for_selector('[data-testid=chat-list]'); settle(p)
    p.locator('[data-testid^=chat-row-]').filter(has_text='— parents').first.click()
    p.wait_for_selector('[data-testid=chat-ask-admin]'); settle(p, 1500); shot(p, '22_chat_class_group')
    p.click('[data-testid=chat-ask-admin]'); p.wait_for_selector('[data-testid=chat-input]'); settle(p)
    p.fill('[data-testid=chat-input]', 'Hello teacher, Rahel was sick today. She will be back tomorrow.')
    p.click('[data-testid=chat-send]'); p.wait_for_timeout(1200)
    p.click('[data-testid=chat-attach]'); p.wait_for_timeout(400); shot(p, '23_chat_attach_menu')
    p.keyboard.press('Escape'); p.wait_for_timeout(300)
    p.set_input_files('[data-testid=chat-file-input]', str(HERE / 'Doctor_note.pdf')); p.wait_for_timeout(2500)
    settle(p); shot(p, '24_chat_private')
    p.locator('[data-testid=chat-messages] p:has-text("Rahel was sick")').first.click(button='right'); p.wait_for_timeout(500)
    shot(p, '25_chat_message_menu')
    p.keyboard.press('Escape')
    p.click('[data-testid=chat-new]') if p.locator('[data-testid=chat-new]').is_visible() else None
    p.goto(B + '/chat'); p.wait_for_selector('[data-testid=chat-list]'); settle(p)
    p.click('[data-testid=chat-new]'); p.wait_for_selector('[data-testid=chat-new-chat]'); settle(p, 1500)
    shot(p, '26_chat_new')
    go(p, '/help', '17_help')
    p.context.close()

    # ---------------------------------------------------------------- front desk / registrar
    r = login(b, 'registrar@demo.test', DESK)
    shot(r, '40_frontdesk_home')
    go(r, '/students/create', '41_register_step1')
    go(r, '/students', '42_students_list')
    r.context.close()

    # ---------------------------------------------------------------- cashier and accountant
    k = login(b, 'cashier@demo.test', DESK)
    go(k, '/payments/collect', '43_collect_payment')
    k.context.close()
    a = login(b, 'accountant@demo.test', DESK)
    shot(a, '45_accountant_home')
    go(a, '/payments/pending', '46_check_payments')
    go(a, '/invoices', '47_invoices')
    a.context.close()

    # ---------------------------------------------------------------- the same chat on a computer, and dark mode
    t = login(b, 'teacher3@demo.test', DESK)
    t.goto(B + '/chat'); t.wait_for_selector('[data-testid=chat-list]'); settle(t)
    t.locator('[data-testid^=chat-row-]').filter(has_text='Kebede').first.click(); settle(t, 1500)
    shot(t, '27_chat_desktop')
    t.context.close()

    # ---------------------------------------------------------------- who staff can message (phone)
    # CHAT-REACH-START
    t = login(b, 'teacher3@demo.test')
    t.goto(B + '/chat'); t.wait_for_selector('[data-testid=chat-list]'); settle(t)
    t.click('[data-testid=chat-new]'); t.wait_for_selector('[data-testid=chat-people-search]')
    t.fill('[data-testid=chat-people-search]', 'Kebede'); t.wait_for_selector('[data-testid^=chat-person-]'); settle(t, 800)
    shot(t, '28_chat_find_parent')
    t.goto(B + '/chat'); t.wait_for_selector('[data-testid=chat-list]'); settle(t)
    t.locator('[data-testid^=chat-row-]').filter(has_text='— parents').first.click()
    t.click('[data-testid=chat-header]'); t.wait_for_selector('[data-testid^=chat-member-message-]'); t.wait_for_timeout(500)
    shot(t, '36_teacher_group_info')
    t.context.close()
    t = login(b, 'principal@demo.test')
    t.goto(B + '/parents'); t.wait_for_selector('[data-testid^=message-person-]'); settle(t)
    t.locator('[data-testid^=message-person-]').first.scroll_into_view_if_needed(); t.evaluate('window.scrollBy(0, 160)'); t.wait_for_timeout(400)
    shot(t, '29_find_parent_message')
    t.goto(B + '/students/22/help'); t.wait_for_selector('[data-testid^=message-person-]'); settle(t)
    t.locator('[data-testid^=message-person-]').first.scroll_into_view_if_needed(); t.evaluate('window.scrollBy(0, 120)'); t.wait_for_timeout(400)
    shot(t, '38_student_parents_message')
    t.context.close()
    # CHAT-REACH-END
    b.close()
