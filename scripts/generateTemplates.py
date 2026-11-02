import os
import openpyxl
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.datavalidation import DataValidation

output_dir = r"F:\Personal Project\Document Analyzer\Docs\Standard_Templates"
os.makedirs(output_dir, exist_ok=True)

# Styling definitions
font_title = Font(name="Calibri", size=14, bold=True, color="1F4E78")
font_subtitle = Font(name="Calibri", size=10, italic=True, color="595959")
font_header = Font(name="Calibri", size=11, bold=True, color="FFFFFF")
font_data = Font(name="Calibri", size=10, color="000000")
font_bold = Font(name="Calibri", size=10, bold=True, color="000000")

fill_header_mcl = PatternFill(start_color="1B365D", end_color="1B365D", fill_type="solid") # Deep Navy
fill_header_daily = PatternFill(start_color="0E6251", end_color="0E6251", fill_type="solid") # Deep Teal/Emerald
fill_zebra = PatternFill(start_color="F2F5F9", end_color="F2F5F9", fill_type="solid")
fill_zebra_teal = PatternFill(start_color="F0F9F8", end_color="F0F9F8", fill_type="solid")
fill_highlight_a = PatternFill(start_color="D4EDDA", end_color="D4EDDA", fill_type="solid") # Light Green
fill_highlight_b = PatternFill(start_color="D1ECF1", end_color="D1ECF1", fill_type="solid") # Light Blue
fill_highlight_c = PatternFill(start_color="FFF3CD", end_color="FFF3CD", fill_type="solid") # Light Yellow
fill_admin = PatternFill(start_color="E2E3E5", end_color="E2E3E5", fill_type="solid") # Light Gray

border_thin = Side(border_style="thin", color="D9D9D9")
cell_border = Border(left=border_thin, right=border_thin, top=border_thin, bottom=border_thin)

align_center = Alignment(horizontal="center", vertical="center")
align_left = Alignment(horizontal="left", vertical="center")
align_header = Alignment(horizontal="center", vertical="center", wrap_text=True)

# -------------------------------------------------------------
# 1. BUILD DOCTOR MASTER LIST (MCL) WITH DROPDOWNS
# -------------------------------------------------------------
def build_mcl_sheet(ws):
    headers = [
        "Sr No", "Doctor Name", "Category", "Hospital Name", "City", 
        "Speciality", "Contact No", "Email ID"
    ]
    
    ws.append(headers)
    ws.row_dimensions[1].height = 28
    
    for col_idx in range(1, len(headers) + 1):
        cell = ws.cell(row=1, column=col_idx)
        cell.font = font_header
        cell.fill = fill_header_mcl
        cell.alignment = align_header
        cell.border = cell_border
        
    sample_mcl = [
        (1, "Dr. PV Naresh", "A", "Medstar Hospital", "Vijayawada", "CVTS", "9444919648", "drnaresh@medstar.com"),
        (2, "Dr. Varun", "A", "Varun Cardiac Centre", "Vijayawada", "CVTS", "9848123456", "drvarun@varuncardiac.com"),
        (3, "Dr. Prashanth Prabhu", "A", "Praveen Cardiac Centre", "Vijayawada", "CVTS", "9849282547", "drprabhu@praveencardiac.com"),
        (4, "Dr. Dilip", "A", "City Cardiac Centre", "Vijayawada", "CVTS", "9908190746", "drdilip@citycardiac.com"),
        (5, "Dr. Harikrishna", "A", "GGH Hospital", "Guntur", "CVTS", "9946591919", "drhari@gghhospital.org"),
        (6, "Dr. Abhay Singh Walia", "B", "Apollo Hospital", "Nashik", "CVTS", "8712245666", "drwalia@apollohospitals.com"),
        (7, "Dr. Jaideep Trivedi", "B", "Apollo Hospital", "Vizag", "CVTS", "8712245667", "drjdtrivedi@yahoo.com"),
        (8, "Dr. Bharathkumar", "B", "Care Hospital", "Vizag", "CVTS", "9894469035", "drbharath@carehospitals.com"),
        (9, "Dr. Ramanakumar", "B", "Seven Hills Hospital", "Vizag", "CVTS", "7382707057", "drgvramanakumar@gmail.com"),
        (10, "Dr. Srinivas Sai", "B", "Ayush Hospital", "Vijayawada", "CVTS", "9848129878", "drsrinivas@ayushhospitals.com"),
        (11, "Dr. Karunakar Pady", "B", "Medicover Hospital", "Vizag", "CVTS", "9849282549", "drkarunakar@medicover.in"),
        (12, "Dr. Rajashekaram", "B", "Pinnacle Hospital", "Vizag", "CVTS", "9000580306", "drraj@pinnacle.com"),
        (13, "Dr. Sandeep Reddy", "C", "KIMS Saveera", "Ananthapur", "CVTS", "9000603000", "drsandeep9@gmail.com"),
        (14, "Dr. Deepak Naphde", "C", "Hinduja Hospital", "Mumbai", "CVTS", "9820123456", "drdeepak@hinduja.com"),
        (15, "Dr. Z Hamdule", "C", "Masina Hospital", "Mumbai", "CVTS", "9820789012", "drhamdule@masina.org")
    ]
    
    for row_idx, rdata in enumerate(sample_mcl, start=2):
        ws.append(rdata)
        ws.row_dimensions[row_idx].height = 20
        is_even = (row_idx % 2 == 0)
        
        for col_idx in range(1, len(rdata) + 1):
            cell = ws.cell(row=row_idx, column=col_idx)
            cell.font = font_data
            cell.border = cell_border
            
            if col_idx == 1:
                cell.alignment = align_center
            elif col_idx == 3: # Category
                cell.alignment = align_center
                if cell.value == "A":
                    cell.fill = fill_highlight_a
                    cell.font = font_bold
                elif cell.value == "B":
                    cell.fill = fill_highlight_b
                    cell.font = font_bold
                elif cell.value == "C":
                    cell.fill = fill_highlight_c
                    cell.font = font_bold
            elif col_idx in [6, 7]:
                cell.alignment = align_center
            else:
                cell.alignment = align_left
                
            if col_idx != 3 and is_even:
                cell.fill = fill_zebra

    # Auto column width
    for col in ws.columns:
        max_len = max(len(str(cell.value or '')) for cell in col)
        col_letter = get_column_letter(col[0].column)
        ws.column_dimensions[col_letter].width = max(max_len + 4, 12)
        
    ws.freeze_panes = "A2"

    # DATA VALIDATION DROPDOWNS FOR DOCTOR MASTER LIST
    # 1. Category Dropdown (Column C: A, B, C)
    dv_category = DataValidation(
        type="list", 
        formula1='"A,B,C"', 
        allow_blank=True,
        showDropDown=False # in openpyxl, False means the dropdown arrow DOES show in Excel
    )
    dv_category.error = "Please select a valid Category: A, B, or C"
    dv_category.errorTitle = "Invalid Category"
    dv_category.prompt = "Select Category:\nA: 2 visits/month\nB: 1 visit/month\nC: 45-day rotation"
    dv_category.promptTitle = "Doctor Category"
    ws.add_data_validation(dv_category)
    dv_category.add("C2:C500")

    # 2. Speciality Dropdown (Column F)
    dv_spec = DataValidation(
        type="list", 
        formula1='"CVTS,Cardiology,CTVS,Vascular,General Surgery,Other"', 
        allow_blank=True,
        showDropDown=False
    )
    dv_spec.error = "Please select Speciality from the dropdown list"
    dv_spec.errorTitle = "Invalid Speciality"
    dv_spec.prompt = "Select doctor speciality"
    dv_spec.promptTitle = "Speciality"
    ws.add_data_validation(dv_spec)
    dv_spec.add("F2:F500")

# -------------------------------------------------------------
# 2. BUILD DAILY ACTIVITY REPORT WITH DROPDOWNS
# -------------------------------------------------------------
def build_daily_sheet(ws, is_combined=False):
    headers = [
        "Date", "Day", "City", "Activity Type", "Doctor Name", 
        "Hospital Name", "Joint Working With", "Products Discussed", "Outcome / Remarks"
    ]
    
    ws.append(headers)
    ws.row_dimensions[1].height = 28
    
    for col_idx in range(1, len(headers) + 1):
        cell = ws.cell(row=1, column=col_idx)
        cell.font = font_header
        cell.fill = fill_header_daily
        cell.alignment = align_header
        cell.border = cell_border
        
    sample_daily = [
        ("01/07/2026", "Wednesday", "Vijayawada", "Doctor Visit", "Dr. PV Naresh", "Medstar Hospital", "Self", "On-X, Grafts", "AVR case planned for Monday; agreed to use On-X valve"),
        ("01/07/2026", "Wednesday", "Vijayawada", "Doctor Visit", "Dr. Varun", "Varun Cardiac Centre", "Self", "On-X, Bioglue", "Demonstrated Bioglue applicator; doctor showed keen interest"),
        ("02/07/2026", "Thursday", "Vijayawada", "Doctor Visit", "Dr. Prashanth Prabhu", "Praveen Cardiac Centre", "Self", "On-X, ATS, Cannulaes", "Followed up on inventory status; good engagement"),
        ("02/07/2026", "Thursday", "Vijayawada", "Doctor Visit", "Dr. Dilip", "City Cardiac Centre", "Self", "Grafts, Bioglue", "Discussion on surgical graft sizing; confirmed order"),
        ("03/07/2026", "Friday", "Guntur", "Doctor Visit", "Dr. Harikrishna", "GGH Hospital", "Area Manager", "On-X, Grafts, Cannulaes", "Joint work with AM; Dr confirmed product evaluation next month"),
        ("04/07/2026", "Saturday", "Vijayawada", "Meeting", "-", "-", "Self", "-", "Weekly Zone Sales Review & Pipeline Analysis at Branch"),
        ("05/07/2026", "Sunday", "Vijayawada", "Weekly Off", "-", "-", "Self", "-", "Sunday / Weekly Off"),
        ("06/07/2026", "Monday", "Vizag", "Doctor Visit", "Dr. Jaideep Trivedi", "Apollo Hospital", "Self", "On-X, Grafts", "Brief meeting between surgeries; promised trial case"),
        ("06/07/2026", "Monday", "Vizag", "Doctor Visit", "Dr. Bharathkumar", "Care Hospital", "Self", "Bioglue, Cannulaes", "Product demo completed; surgeon requested catalogue"),
        ("07/07/2026", "Tuesday", "Vizag", "Doctor Visit", "Dr. Ramanakumar", "Seven Hills Hospital", "Self", "On-X, ATS", "Routine follow-up; stable usage"),
        ("07/07/2026", "Tuesday", "Vizag", "Doctor Visit", "Dr. Karunakar Pady", "Medicover Hospital", "Self", "On-X, Grafts", "Discussed hemodynamic benefits of On-X bileaflet valve"),
        ("08/07/2026", "Wednesday", "Nashik", "Doctor Visit", "Dr. Abhay Singh Walia", "Apollo Hospital", "Self", "On-X, Grafts, Bioglue", "Detailed clinical discussion; requested sizing set"),
        ("09/07/2026", "Thursday", "Vijayawada", "Admin", "-", "-", "Self", "-", "Tender documentation and expense claims submission at HQ"),
        ("15/07/2026", "Wednesday", "Vijayawada", "Doctor Visit", "Dr. PV Naresh", "Medstar Hospital", "Self", "On-X Valve", "Second cycle visit (Class A 15-day compliance); case supported"),
        ("16/07/2026", "Thursday", "Vijayawada", "Doctor Visit", "Dr. Varun", "Varun Cardiac Centre", "Area Manager", "On-X, Bioglue", "Second cycle visit (Class A compliance); confirmed repeat orders")
    ]
    
    for row_idx, rdata in enumerate(sample_daily, start=2):
        ws.append(rdata)
        ws.row_dimensions[row_idx].height = 20
        is_even = (row_idx % 2 == 0)
        is_admin_or_meet = rdata[3] in ["Admin", "Meeting", "Weekly Off", "Leave"]
        
        for col_idx in range(1, len(rdata) + 1):
            cell = ws.cell(row=row_idx, column=col_idx)
            cell.font = font_data
            cell.border = cell_border
            
            if col_idx in [1, 2, 4]:
                cell.alignment = align_center
            else:
                cell.alignment = align_left
                
            if is_admin_or_meet:
                cell.fill = fill_admin
            elif is_even:
                cell.fill = fill_zebra_teal

    # Auto column width
    for col in ws.columns:
        max_len = max(len(str(cell.value or '')) for cell in col)
        col_letter = get_column_letter(col[0].column)
        ws.column_dimensions[col_letter].width = max(max_len + 4, 12)
        
    ws.column_dimensions["A"].width = 14
    ws.column_dimensions["I"].width = 45
    ws.freeze_panes = "A2"

    # DATA VALIDATION DROPDOWNS FOR DAILY REPORT
    # 1. Day of Week Dropdown (Column B)
    dv_day = DataValidation(
        type="list", 
        formula1='"Monday,Tuesday,Wednesday,Thursday,Friday,Saturday,Sunday"', 
        allow_blank=True,
        showDropDown=False
    )
    dv_day.prompt = "Select Day of Week"
    dv_day.promptTitle = "Day"
    ws.add_data_validation(dv_day)
    dv_day.add("B2:B2000")

    # 2. Activity Type Dropdown (Column D)
    dv_activity = DataValidation(
        type="list", 
        formula1='"Doctor Visit,Admin,Meeting,Travel,Leave,Weekly Off"', 
        allow_blank=True,
        showDropDown=False
    )
    dv_activity.error = "Please select a valid Activity Type from the dropdown"
    dv_activity.errorTitle = "Invalid Activity Type"
    dv_activity.prompt = "Select Activity Type:\n• Doctor Visit\n• Admin\n• Meeting\n• Travel\n• Leave\n• Weekly Off"
    dv_activity.promptTitle = "Activity Type"
    ws.add_data_validation(dv_activity)
    dv_activity.add("D2:D2000")

    # 3. Joint Working With Dropdown (Column G)
    dv_joint = DataValidation(
        type="list", 
        formula1='"Self,Area Manager,Regional Sales Manager,Zonal Manager,Other"', 
        allow_blank=True,
        showDropDown=False
    )
    dv_joint.prompt = "Select Joint Working status"
    dv_joint.promptTitle = "Joint Working"
    ws.add_data_validation(dv_joint)
    dv_joint.add("G2:G2000")

    # 4. In combined workbook, link Doctor Name (Column E) to Doctor_Master_List sheet!
    if is_combined:
        dv_doc = DataValidation(
            type="list", 
            formula1="Doctor_Master_List!$B$2:$B$100", 
            allow_blank=True,
            showDropDown=False
        )
        dv_doc.prompt = "Select Doctor from Master MCL list"
        dv_doc.promptTitle = "Assigned Doctor"
        ws.add_data_validation(dv_doc)
        dv_doc.add("E2:E2000")

# -------------------------------------------------------------
# 3. BUILD GUIDELINES SHEET (FOR PPT ATTACHMENT)
# -------------------------------------------------------------
def build_guidelines_sheet(ws):
    ws.column_dimensions["A"].width = 6
    ws.column_dimensions["B"].width = 28
    ws.column_dimensions["C"].width = 50
    ws.column_dimensions["D"].width = 35
    
    ws["B2"] = "FIELD FORCE AUTOMATION: STANDARD TEMPLATE GUIDELINES"
    ws["B2"].font = font_title
    
    ws["B3"] = "Mandatory operational rules for 100% automated parsing and instant audit compliance"
    ws["B3"].font = font_subtitle
    
    headers = ["Section", "Golden Rule", "Standard Operational Procedure (SOP)", "Dropdown & Validation Features"]
    for c_idx, h in enumerate(headers, start=1):
        cell = ws.cell(row=5, column=c_idx)
        cell.value = h
        cell.font = font_header
        cell.fill = fill_header_mcl
        cell.alignment = align_header
        cell.border = cell_border
    ws.row_dimensions[5].height = 26
    
    rules = [
        ("1", "Exact 1-to-1 Doctor Naming", "Doctor names in Daily Report must strictly match the Master MCL list. In the combined workbook, Doctor Name provides a direct dropdown of master doctors.", "Dropdown enabled from Master Doctor List (B2:B100)."),
        ("2", "Single Row Per Doctor Visit", "Never bundle multiple doctors in one cell (e.g. 'Dr. Varun, Dr. Dilip'). Enter each doctor visit as an independent row.", "Enables precise timestamping, gap calculation, and visit frequency compliance."),
        ("3", "Explicit Date on Every Row", "Always enter the full DD/MM/YYYY date on every row. Do not leave dates blank for consecutive meetings.", "Eliminates date inheritance errors, Excel US-locale flips, and month misalignment."),
        ("4", "Strict Activity Classification", "Classify non-doctor activities clearly using the Activity Type dropdown: 'Doctor Visit', 'Admin', 'Meeting', 'Travel', 'Leave', 'Weekly Off'.", "Built-in Data Validation dropdown on Column D (D2:D2000)."),
        ("5", "Standard Category Coding (MCL)", "MCL Category column must strictly contain only 'A', 'B', or 'C' selected from the dropdown menu.", "Built-in Data Validation dropdown on Column C (C2:C500) enforcing 'A', 'B', or 'C'."),
        ("6", "Day of Week & Joint Working", "Select Day and Joint Working status directly from the pre-configured dropdowns.", "Built-in Data Validation dropdowns on Column B (Day) and Column G (Joint Working).")
    ]
    
    for r_idx, rvals in enumerate(rules, start=6):
        ws.row_dimensions[r_idx].height = 42
        for c_idx, val in enumerate(rvals, start=1):
            cell = ws.cell(row=r_idx, column=c_idx)
            cell.value = val
            cell.font = font_data
            cell.border = cell_border
            if c_idx == 1:
                cell.alignment = align_center
                cell.font = font_bold
            elif c_idx == 2:
                cell.alignment = align_left
                cell.font = font_bold
            else:
                cell.alignment = Alignment(horizontal="left", vertical="center", wrap_text=True)
            if r_idx % 2 == 0:
                cell.fill = fill_zebra

# -------------------------------------------------------------
# SAVE WORKBOOKS
# -------------------------------------------------------------
# 1. Doctor Master List standalone
wb_mcl = openpyxl.Workbook()
ws_mcl = wb_mcl.active
ws_mcl.title = "Doctor_Master_List"
build_mcl_sheet(ws_mcl)
path_mcl = os.path.join(output_dir, "Universal_Doctor_Master_List_Template.xlsx")
wb_mcl.save(path_mcl)
print(f"Saved: {path_mcl}")

# 2. Daily Activity Report standalone
wb_daily = openpyxl.Workbook()
ws_daily = wb_daily.active
ws_daily.title = "Daily_Activity_Report"
build_daily_sheet(ws_daily, is_combined=False)
path_daily = os.path.join(output_dir, "Universal_Daily_Activity_Report_Template.xlsx")
wb_daily.save(path_daily)
print(f"Saved: {path_daily}")

# 3. Master Consolidated Workbook (All in One with Linked Doctor Dropdown)
wb_all = openpyxl.Workbook()
ws_all_mcl = wb_all.active
ws_all_mcl.title = "Doctor_Master_List"
build_mcl_sheet(ws_all_mcl)

ws_all_daily = wb_all.create_sheet(title="Daily_Activity_Report")
build_daily_sheet(ws_all_daily, is_combined=True)

ws_all_guide = wb_all.create_sheet(title="PPT_Guidelines_&_SOP")
build_guidelines_sheet(ws_all_guide)

path_all = os.path.join(output_dir, "Universal_Field_Force_Standard_Templates.xlsx")
wb_all.save(path_all)
print(f"Saved: {path_all}")

# Copy to root locations for convenience
import shutil
try:
    shutil.copy2(path_all, r"F:\Personal Project\Document Analyzer\Universal_Field_Force_Standard_Templates.xlsx")
except Exception as e:
    print(f"Notice: Could not overwrite workspace root copy ({e})")

try:
    shutil.copy2(path_all, r"F:\Personal Project\All Employees\Universal_Field_Force_Standard_Templates.xlsx")
    print("Copied master templates to All Employees folder")
except Exception as e:
    print(f"Notice: All Employees file currently open in Excel ({e}). Target in Docs\\Standard_Templates is fully updated.")
