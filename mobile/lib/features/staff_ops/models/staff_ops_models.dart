class StaffAttendanceRow {
  final String staffId;
  final String name;
  final String role;
  final String employeeId;
  final String phone;
  final String avatar;
  final String? assignedClass;
  final String designation;
  String status;
  final bool isMarked;
  final String? checkInTime;
  final String? checkOutTime;
  final String? markedVia;
  String remarks;
  final bool onApprovedLeave;
  final bool isSelfLocked;

  StaffAttendanceRow({
    required this.staffId,
    required this.name,
    required this.role,
    required this.employeeId,
    required this.phone,
    required this.avatar,
    this.assignedClass,
    required this.designation,
    required this.status,
    required this.isMarked,
    this.checkInTime,
    this.checkOutTime,
    this.markedVia,
    required this.remarks,
    required this.onApprovedLeave,
    required this.isSelfLocked,
  });

  factory StaffAttendanceRow.fromJson(Map<String, dynamic> j) =>
      StaffAttendanceRow(
        staffId: (j['staffId'] ?? '').toString(),
        name: (j['name'] ?? 'Staff').toString(),
        role: (j['role'] ?? 'staff').toString(),
        employeeId: (j['employeeId'] ?? 'N/A').toString(),
        phone: (j['phone'] ?? '').toString(),
        avatar: (j['avatar'] ?? '').toString(),
        assignedClass: j['assignedClass']?.toString(),
        designation: (j['designation'] ?? '').toString(),
        status: (j['status'] ?? 'Not Marked').toString(),
        isMarked: j['isMarked'] == true,
        checkInTime: j['checkInTime']?.toString(),
        checkOutTime: j['checkOutTime']?.toString(),
        markedVia: j['markedVia']?.toString(),
        remarks: (j['remarks'] ?? '').toString(),
        onApprovedLeave: j['onApprovedLeave'] == true,
        isSelfLocked: j['isSelfLocked'] == true,
      );
}

class StaffLeaveItem {
  final String id;
  final String staffName;
  final String staffRole;
  final String employeeId;
  final String leaveType;
  final bool isPaid;
  final String fromDate;
  final String toDate;
  final num totalDays;
  final String reason;
  final String status;
  final bool requiresAdminApproval;
  final bool canApprove;

  StaffLeaveItem({
    required this.id,
    required this.staffName,
    required this.staffRole,
    required this.employeeId,
    required this.leaveType,
    required this.isPaid,
    required this.fromDate,
    required this.toDate,
    required this.totalDays,
    required this.reason,
    required this.status,
    required this.requiresAdminApproval,
    required this.canApprove,
  });

  factory StaffLeaveItem.fromJson(Map<String, dynamic> j) {
    final staff = j['staffId'] is Map<String, dynamic>
        ? j['staffId'] as Map<String, dynamic>
        : <String, dynamic>{};
    return StaffLeaveItem(
      id: (j['_id'] ?? '').toString(),
      staffName: (staff['name'] ?? 'Staff Member').toString(),
      staffRole: (staff['role'] ?? 'staff').toString(),
      employeeId: (staff['employeeId'] ?? 'N/A').toString(),
      leaveType: (j['leaveType'] ?? 'Casual Leave').toString(),
      isPaid: j['isPaid'] != false,
      fromDate: (j['fromDate'] ?? '').toString(),
      toDate: (j['toDate'] ?? '').toString(),
      totalDays: (j['totalDays'] is num) ? j['totalDays'] as num : 1,
      reason: (j['reason'] ?? '').toString(),
      status: (j['status'] ?? 'Pending').toString(),
      requiresAdminApproval: j['requiresAdminApproval'] == true,
      canApprove: j['canApprove'] == true,
    );
  }
}

class FreeTeacherOption {
  final String id;
  final String name;
  final String employeeId;
  final bool teachesSubject;
  final String attendanceStatus;

  FreeTeacherOption({
    required this.id,
    required this.name,
    required this.employeeId,
    required this.teachesSubject,
    required this.attendanceStatus,
  });

  factory FreeTeacherOption.fromJson(Map<String, dynamic> j) =>
      FreeTeacherOption(
        id: (j['_id'] ?? '').toString(),
        name: (j['name'] ?? 'Teacher').toString(),
        employeeId: (j['employeeId'] ?? '').toString(),
        teachesSubject: j['teachesSubject'] == true,
        attendanceStatus: (j['attendanceStatus'] ?? 'Not Marked').toString(),
      );
}

class ArrangementSlot {
  final String grade;
  final int periodIndex;
  final String startTime;
  final String endTime;
  final String subject;
  final String room;
  final String absentTeacherId;
  final String absentTeacherName;
  final String absentStatus;
  final String? assignedId;
  final String? substituteTeacherName;
  final List<FreeTeacherOption> freeTeachers;

  ArrangementSlot({
    required this.grade,
    required this.periodIndex,
    required this.startTime,
    required this.endTime,
    required this.subject,
    required this.room,
    required this.absentTeacherId,
    required this.absentTeacherName,
    required this.absentStatus,
    this.assignedId,
    this.substituteTeacherName,
    required this.freeTeachers,
  });

  bool get isAssigned => assignedId != null && assignedId!.isNotEmpty;

  factory ArrangementSlot.fromJson(Map<String, dynamic> j) {
    final assigned = j['assigned'] is Map<String, dynamic>
        ? j['assigned'] as Map<String, dynamic>
        : null;
    final rawFree = j['freeTeachers'] is List ? j['freeTeachers'] as List : [];
    return ArrangementSlot(
      grade: (j['grade'] ?? '').toString(),
      periodIndex:
          (j['periodIndex'] is num) ? (j['periodIndex'] as num).toInt() : 0,
      startTime: (j['startTime'] ?? '').toString(),
      endTime: (j['endTime'] ?? '').toString(),
      subject: (j['subject'] ?? '').toString(),
      room: (j['room'] ?? '').toString(),
      absentTeacherId: (j['absentTeacherId'] ?? '').toString(),
      absentTeacherName: (j['absentTeacherName'] ?? '').toString(),
      absentStatus: (j['absentStatus'] ?? 'Absent').toString(),
      assignedId: assigned?['_id']?.toString(),
      substituteTeacherName: assigned?['substituteTeacherName']?.toString(),
      freeTeachers: rawFree
          .whereType<Map<String, dynamic>>()
          .map(FreeTeacherOption.fromJson)
          .toList(),
    );
  }
}

class ArrangementDuty {
  final String id;
  final String grade;
  final String subject;
  final String startTime;
  final String endTime;
  final String room;
  final String absentTeacherName;

  ArrangementDuty({
    required this.id,
    required this.grade,
    required this.subject,
    required this.startTime,
    required this.endTime,
    required this.room,
    required this.absentTeacherName,
  });

  factory ArrangementDuty.fromJson(Map<String, dynamic> j) => ArrangementDuty(
        id: (j['_id'] ?? '').toString(),
        grade: (j['grade'] ?? '').toString(),
        subject: (j['subject'] ?? '').toString(),
        startTime: (j['startTime'] ?? '').toString(),
        endTime: (j['endTime'] ?? '').toString(),
        room: (j['room'] ?? '').toString(),
        absentTeacherName:
            (j['absentTeacherName'] ?? 'Absent Faculty').toString(),
      );
}

class TeachingLogRecord {
  final String id;
  final String grade;
  final String subject;
  final String startTime;
  final String chapterName;
  final String topicTaught;
  final String teachingStatus;
  final String homeworkText;
  final bool homeworkSynced;
  final bool isVerified;
  final String entryMode;
  final String teacherName;
  final String? verifiedByName;

  TeachingLogRecord({
    required this.id,
    required this.grade,
    required this.subject,
    required this.startTime,
    required this.chapterName,
    required this.topicTaught,
    required this.teachingStatus,
    required this.homeworkText,
    required this.homeworkSynced,
    required this.isVerified,
    required this.entryMode,
    required this.teacherName,
    this.verifiedByName,
  });

  factory TeachingLogRecord.fromJson(Map<String, dynamic> j) {
    final teacher = j['teacherId'] is Map<String, dynamic>
        ? j['teacherId'] as Map<String, dynamic>
        : <String, dynamic>{};
    final verifier = j['verifiedBy'] is Map<String, dynamic>
        ? j['verifiedBy'] as Map<String, dynamic>
        : null;
    return TeachingLogRecord(
      id: (j['_id'] ?? '').toString(),
      grade: (j['grade'] ?? '').toString(),
      subject: (j['subject'] ?? '').toString(),
      startTime: (j['startTime'] ?? '').toString(),
      chapterName: (j['chapterName'] ?? '').toString(),
      topicTaught: (j['topicTaught'] ?? '').toString(),
      teachingStatus: (j['teachingStatus'] ?? 'Ongoing').toString(),
      homeworkText: (j['homeworkText'] ?? '').toString(),
      homeworkSynced: j['homeworkSynced'] == true,
      isVerified: j['isVerified'] == true,
      entryMode: (j['entryMode'] ?? 'Self').toString(),
      teacherName: (teacher['name'] ?? '').toString(),
      verifiedByName: verifier?['name']?.toString(),
    );
  }
}

class TeachingPeriodSlot {
  final String grade;
  final int periodIndex;
  final String startTime;
  final String endTime;
  final String subject;
  final String room;
  final String teacherId;
  final String teacherName;
  final String teacherEmpId;
  final bool isArrangement;
  final String coveringFor;
  final TeachingLogRecord? log;

  TeachingPeriodSlot({
    required this.grade,
    required this.periodIndex,
    required this.startTime,
    required this.endTime,
    required this.subject,
    required this.room,
    required this.teacherId,
    required this.teacherName,
    required this.teacherEmpId,
    required this.isArrangement,
    required this.coveringFor,
    this.log,
  });

  factory TeachingPeriodSlot.fromJson(Map<String, dynamic> j) =>
      TeachingPeriodSlot(
        grade: (j['grade'] ?? '').toString(),
        periodIndex:
            (j['periodIndex'] is num) ? (j['periodIndex'] as num).toInt() : 0,
        startTime: (j['startTime'] ?? '').toString(),
        endTime: (j['endTime'] ?? '').toString(),
        subject: (j['subject'] ?? '').toString(),
        room: (j['room'] ?? '').toString(),
        teacherId: (j['teacherId'] ?? '').toString(),
        teacherName: (j['teacherName'] ?? '').toString(),
        teacherEmpId: (j['teacherEmpId'] ?? '').toString(),
        isArrangement: j['isArrangement'] == true,
        coveringFor:
            (j['coveringFor'] ?? j['originalTeacherName'] ?? '').toString(),
        log: j['log'] is Map<String, dynamic>
            ? TeachingLogRecord.fromJson(j['log'] as Map<String, dynamic>)
            : null,
      );
}

class PayrollRowModel {
  final String id;
  final String staffId;
  final String staffName;
  final String staffRole;
  final String employeeId;
  final String month;
  final String status;
  final String payslipNumber;
  final String paymentMode;
  final String transactionRef;
  final num baseSalary;
  final num bonus;
  final num attendanceDeduction;
  final num advanceDeduction;
  final double transportDeduction;
  final String transportDeductionNote;
  final num otherDeduction;
  final num netPayable;
  final int present;
  final int late;
  final int halfDay;
  final int absent;
  final int paidLeave;
  final int unpaidLeave;
  final bool isSelf;
  final bool canMarkPaid;
  final String upiId;
  final String accountNumber;
  final String ifscCode;

  PayrollRowModel({
    required this.id,
    required this.staffId,
    required this.staffName,
    required this.staffRole,
    required this.employeeId,
    required this.month,
    required this.status,
    required this.payslipNumber,
    required this.paymentMode,
    required this.transactionRef,
    required this.baseSalary,
    required this.bonus,
    required this.attendanceDeduction,
    required this.advanceDeduction,
    this.transportDeduction = 0,
    this.transportDeductionNote = '',
    required this.otherDeduction,
    required this.netPayable,
    required this.present,
    required this.late,
    required this.halfDay,
    required this.absent,
    required this.paidLeave,
    required this.unpaidLeave,
    required this.isSelf,
    required this.canMarkPaid,
    required this.upiId,
    required this.accountNumber,
    required this.ifscCode,
  });

  num get totalDeductions =>
      attendanceDeduction +
      advanceDeduction +
      transportDeduction +
      otherDeduction;

  factory PayrollRowModel.fromJson(Map<String, dynamic> j) {
    final staff = j['staffId'] is Map<String, dynamic>
        ? j['staffId'] as Map<String, dynamic>
        : <String, dynamic>{};
    final bank = staff['bankDetails'] is Map<String, dynamic>
        ? staff['bankDetails'] as Map<String, dynamic>
        : <String, dynamic>{};
    final att = j['attendanceBreakdown'] is Map<String, dynamic>
        ? j['attendanceBreakdown'] as Map<String, dynamic>
        : <String, dynamic>{};
    final earn = j['earnings'] is Map<String, dynamic>
        ? j['earnings'] as Map<String, dynamic>
        : <String, dynamic>{};
    final ded = j['deductions'] is Map<String, dynamic>
        ? j['deductions'] as Map<String, dynamic>
        : <String, dynamic>{};

    return PayrollRowModel(
      id: (j['_id'] ?? '').toString(),
      staffId: (staff['_id'] ?? j['staffId'] ?? '').toString(),
      staffName: (staff['name'] ?? 'Staff').toString(),
      staffRole: (staff['role'] ?? 'staff').toString(),
      employeeId:
          (staff['employeeId'] ?? staff['customId'] ?? 'N/A').toString(),
      month: (j['month'] ?? '').toString(),
      status: (j['status'] ?? 'Draft').toString(),
      payslipNumber: (j['payslipNumber'] ?? '').toString(),
      paymentMode: (j['paymentMode'] ?? '').toString(),
      transactionRef: (j['transactionRef'] ?? '').toString(),
      baseSalary: (j['baseSalary'] is num) ? j['baseSalary'] as num : 0,
      bonus: (earn['bonus'] is num) ? earn['bonus'] as num : 0,
      attendanceDeduction: (ded['attendanceDeduction'] is num)
          ? ded['attendanceDeduction'] as num
          : 0,
      advanceDeduction:
          (ded['advanceDeduction'] is num) ? ded['advanceDeduction'] as num : 0,
      transportDeduction: ((ded['transportDeduction'] ?? 0) as num).toDouble(),
      transportDeductionNote: (ded['transportDeductionNote'] ?? '').toString(),
      otherDeduction:
          (ded['otherDeduction'] is num) ? ded['otherDeduction'] as num : 0,
      netPayable: (j['netPayable'] is num) ? j['netPayable'] as num : 0,
      present: (att['present'] is num) ? (att['present'] as num).toInt() : 0,
      late: (att['late'] is num) ? (att['late'] as num).toInt() : 0,
      halfDay: (att['halfDay'] is num) ? (att['halfDay'] as num).toInt() : 0,
      absent: (att['absent'] is num) ? (att['absent'] as num).toInt() : 0,
      paidLeave:
          (att['paidLeave'] is num) ? (att['paidLeave'] as num).toInt() : 0,
      unpaidLeave:
          (att['unpaidLeave'] is num) ? (att['unpaidLeave'] as num).toInt() : 0,
      isSelf: j['isSelf'] == true,
      canMarkPaid: j['canMarkPaid'] == true,
      upiId: (bank['upiId'] ?? '').toString(),
      accountNumber: (bank['accountNumber'] ?? '').toString(),
      ifscCode: (bank['ifscCode'] ?? '').toString(),
    );
  }
}
