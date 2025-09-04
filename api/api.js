var userModel = require('../models/user');
var classModel = require('../models/class');
var recordModel = require('../models/record');
var leaveModel = require('../models/leave'); 
var timetableModel = require('../models/timetable'); 
var programmeModel = require('../models/programme');
var semesterModel = require('../models/semester');
var timetableNewModels = require('../models/timetableNew');
var mongoose = require('mongoose'); // for ObjectId validation
var Timetable = timetableNewModels.Timetable;
var TimetableSlot = timetableNewModels.TimetableSlot;
var fs = require('fs')

const Excel = require('exceljs');
const record = require('../models/record');

//Function that returns the details of each class
async function forClassDeatils(classId) {
    
    // Handle special case for "default_class" or invalid ObjectIds
    if (!mongoose.Types.ObjectId.isValid(classId)) {
        console.log('Debug - Invalid classId:', classId, 'creating mock classroom');
        // Create a mock classroom for default_class records
        var classroom = {
            _id: classId,
            name: 'Default Class',
            students: [],
            totLec: 0
        };
    } else {
        var classroom = await classModel.findById(classId);
        if (!classroom) {
            console.log('Debug - Classroom not found for ID:', classId);
            return { classroom: null, stuArray: [], totalPercent: "0", totalP: 0 };
        }
    }

    // Handle student mapping differently for default_class
    var stuArray = [];
    if (classroom.students && classroom.students.length > 0) {
        var studentPromise = classroom.students.map(async (stuId) => {
            var students = await userModel.findById(stuId)
            //console.log(students)
            return students
        });

        stuArray = await Promise.all(studentPromise);
        // Filter out null/undefined students that may have been deleted from database
        stuArray = stuArray.filter(student => student && student.name && student.rollnumber);
        stuArray.sort(dynamicSort("rollnumber"));
    } else {
        // For default_class or classes without enrolled students, get students from attendance records
        console.log('Debug - Getting students from attendance records for', classroom.name);
        var resp = await recordModel.find({ 'data.Class': classId.toString() });
        
        // Collect unique students from all attendance records
        var uniqueStudentsMap = new Map();
        
        resp.forEach(record => {
            if (record.data.Name && record.data.RollNo && Array.isArray(record.data.Name) && Array.isArray(record.data.RollNo)) {
                for (let i = 0; i < record.data.Name.length; i++) {
                    const studentName = record.data.Name[i];
                    const studentRoll = record.data.RollNo[i];
                    
                    if (studentName && studentRoll) {
                        const key = `${studentName}-${studentRoll}`;
                        if (!uniqueStudentsMap.has(key)) {
                            uniqueStudentsMap.set(key, {
                                name: studentName,
                                rollnumber: studentRoll.toString(),
                                email: `${studentRoll}@student.tarc.edu.my` // Generate email based on roll number
                            });
                        }
                    }
                }
            }
        });
        
        // Convert map to array
        stuArray = Array.from(uniqueStudentsMap.values());
        stuArray.sort(dynamicSort("rollnumber"));
    }

    var resp = await recordModel.find({ 'data.Class': classId.toString() })

    var response = JSON.parse(JSON.stringify(resp))
    
    // Calculate total lectures dynamically based on actual attendance records
    const totalLectures = response.length;
    classroom.totLec = totalLectures; // Update the total lecture count
    
    var totalP = 0
    for (i = 0; i < stuArray.length; i++) {
        var k = 0;
        let student = stuArray[i]
        
        // Skip null/undefined students
        if (!student || !student.name) {
            stuArray[i] = null; // Mark for removal
            continue;
        }
        

        
        for (j = 0; j < response.length; j++) {
            let foundByRollNo = false;
            
            // First try to match by roll number (most reliable)
            if (response[j].data.RollNo && response[j].data.RollNo.length > 0) {
                for (w = 0; w < response[j].data.RollNo.length; w++) {
                    if (parseInt(student.rollnumber) == response[j].data.RollNo[w]) {
                        // Count as present if status is "Present" or "On Leave" or if no status field exists 
                        const status = response[j].data.Status && response[j].data.Status[w] 
                            ? response[j].data.Status[w] 
                            : 'Present'; // Default to Present for 
                        
                        if (status === 'Present' || status === 'On Leave') {
                            k++;
                        }
                        foundByRollNo = true;
                        break; // Found match, no need to check other roll numbers in this record
                    }
                }
            }
            
            // If no roll number match found, fallback to name matching (if roll number changed)
            if (!foundByRollNo && response[j].data.Name && response[j].data.Name.length > 0) {
                for (w = 0; w < response[j].data.Name.length; w++) {
                    if (student.name == response[j].data.Name[w]) {
                        // Count as present if status is "Present" or "On Leave" or if no status field exists 
                        const status = response[j].data.Status && response[j].data.Status[w] 
                            ? response[j].data.Status[w] 
                            : 'Present'; // Default to Present for 
                        
                        if (status === 'Present' || status === 'On Leave') {
                            k++;
                        }
                        break; // Found match, no need to check other names in this record
                    }
                }
            }
        }
        totalP += k
        stuArray[i]["counts"] = k.toString()
        if (classroom.totLec == 0)
            stuArray[i]["percent"] = 0
        else
            stuArray[i]["percent"] = ((k / (classroom.totLec)) * 100).toFixed(2).toString()
    }
    
    // Filter out null students
    stuArray = stuArray.filter(student => student !== null);
    classroom.studentDetails = stuArray
    if (classroom.totLec == 0)
        var totalPercent = 0
    else
        var totalPercent = (((totalP) / (classroom.totLec * stuArray.length)) * 100).toFixed(2).toString()


    var obj = { classroom: classroom, stuArray: stuArray, totalPercent: totalPercent, totalP: totalP }

    return obj


}

//Function that returns all the classes of the teacher
async function forTeacherClasses(teacherId, includeArchived = false) {

    var allClasses = []
    var query = { 'owner': teacherId }
    
    // By default, only show non-archived classes
    if (!includeArchived) {
        query.archived = { $ne: true }
    }
    
    var classrooms = await classModel.find(query)

    for (classes of classrooms) {
        var obj = forClassDeatils(classes._id)
        var ob = await obj
        var classroom = ob.classroom
        var stuArray = ob.stuArray
        classroom.studentDetails = stuArray
        classroom.totalP = ob.totalP
        classroom.totalPercent = ob.totalPercent
        allClasses.push(classroom)
    }

    //console.log(allClasses[0].studentDetails)

    return allClasses
}

function dynamicSort(property) {
    var sortOrder = 1;
    if (property[0] === "-") {
        sortOrder = -1;
        property = property.substr(1);
    }
    return function (a, b) {
        // Handle null/undefined objects
        if (!a || !b) {
            if (!a && !b) return 0;
            if (!a) return 1 * sortOrder;
            if (!b) return -1 * sortOrder;
        }
        
        // Handle null/undefined properties
        var aVal = a[property];
        var bVal = b[property];
        
        if (aVal == null && bVal == null) return 0;
        if (aVal == null) return 1 * sortOrder;
        if (bVal == null) return -1 * sortOrder;
        
        var result = (aVal < bVal) ? -1 : (aVal > bVal) ? 1 : 0;
        return result * sortOrder;
    }
}

//students of a teacher i.e part of aleast one class
async function myClassStudents(classes, teacherId) {

    var classrooms = classes;
    var users = await userModel.find({ 'who': "1" });

    //let notInMyClassStudents = [];
    let InMyClassStudents = [];
    for (classroom of classrooms) {
        users.map((user) => {
            classroom.students.map((stuId) => {
                if (stuId.equals(user._id)) {
                    flag = 0
                    for (myStudent of InMyClassStudents) {
                        if (myStudent._id.equals(stuId)) {
                            flag = 1
                            break;
                        }
                    }
                    if (flag == 0) {
                        InMyClassStudents.push(user);
                    }
                }
            });
        });
    }
    // Filter out any null/undefined students and sort
    InMyClassStudents = InMyClassStudents.filter(student => student && student.rollnumber);
    InMyClassStudents.sort(dynamicSort("rollnumber"));
    //console.log(InMyClassStudents)
    return InMyClassStudents;
}

//Function that creates a XL file for the face recognition model
async function creatXl(classId) {

    let workbook = new Excel.Workbook()
    let worksheet = workbook.addWorksheet('students_db')

    worksheet.columns = [
        { header: 'name', key: 'name' },
        { header: 'image', key: 'image' },
        { header: 'roll_no', key: 'roll_no' },
        { header: 'classid', key: 'classid' }
    ]

    var data = await classModel.findById({ _id: classId })
    //console.log(data)
    var l = data.students.length
    var stu = data.students

    for (i = 0; i < l; i++) {
        var a = stu[i]
        var student = await userModel.findById(a)
        
        // Skip null/undefined students
        if (!student || !student.name || !student.rollnumber) {
            continue;
        }
        
        var obj = {}
        obj["name"] = student.name
        obj["image"] = student.rollnumber + ".jpg"
        obj["roll_no"] = student.rollnumber
        obj["classid"] = JSON.parse(JSON.stringify(data._id))

        worksheet.addRow(obj)
        workbook.xlsx.writeFile('./Py-Scripts/students/students_db.xlsx')
    }
}

//Function that creates a XL file for the attendance with new format matching webpage
async function createNewXlAttSheet(attendanceData, classes, response, owner, counter) {
    let workbook = new Excel.Workbook();
    let worksheet = workbook.addWorksheet('attendance_sheet');

    // Create columns matching the webpage format
    var columns = [
        { header: 'Student ID', key: 'studentId', width: 12 },
        { header: 'Student Name', key: 'studentName', width: 20 },
        { header: 'Programme', key: 'programme', width: 15 },
    ];
    
    // Add class columns
    for (let i = 0; i < classes.length; i++) {
        columns.push({ header: classes[i].name, key: classes[i].name, width: 15 });
    }
    
    // Add Overall % and Status columns
    columns.push({ header: 'Overall %', key: 'overall', width: 12 });
    columns.push({ header: 'Status', key: 'status', width: 15 });
    
    worksheet.columns = columns;

    // Add data rows
    for (let k = 0; k < attendanceData.length; k++) {
        const student = attendanceData[k];
        var rowData = {
            studentId: student.rollNumber,
            studentName: student.studentName,
            programme: student.programme
        };
        
        // Add class attendance percentages
        for (let classObj of classes) {
            const attendance = student.classAttendance[classObj.name];
            if (attendance) {
                rowData[classObj.name] = attendance.percentage + '%';
            } else {
                rowData[classObj.name] = 'N/A';
            }
        }
        
        // Add overall percentage and status
        rowData.overall = student.overallAttendance + '%';
        rowData.status = student.status;
        
        worksheet.addRow(rowData);
    }

    // Style the worksheet
    const colSize = columns.length;
    
    // Header row styling
    const headerRow = worksheet.getRow(1);
    headerRow.height = 25;
    for (let i = 1; i <= colSize; i++) {
        const cell = headerRow.getCell(i);
        cell.font = { bold: true, size: 12, name: 'Arial' };
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
        cell.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: 'FFE8E8E8' }
        };
        cell.border = {
            top: { style: 'thin' },
            left: { style: 'thin' },
            bottom: { style: 'thin' },
            right: { style: 'thin' }
        };
    }

    // Data rows styling and color coding
    for (let rowNum = 2; rowNum <= attendanceData.length + 1; rowNum++) {
        const row = worksheet.getRow(rowNum);
        const student = attendanceData[rowNum - 2];
        
        for (let colNum = 1; colNum <= colSize; colNum++) {
            const cell = row.getCell(colNum);
            cell.font = { name: 'Arial', size: 10 };
            cell.alignment = { vertical: 'middle', horizontal: 'center' };
            cell.border = {
                top: { style: 'thin' },
                left: { style: 'thin' },
                bottom: { style: 'thin' },
                right: { style: 'thin' }
            };
        }
        
        // Color code class attendance cells based on percentage
        for (let classObj of classes) {
            const cell = row.getCell(classObj.name);
            const attendance = student.classAttendance[classObj.name];
            
            if (attendance && attendance.percentage !== 'N/A') {
                const percentage = parseFloat(attendance.percentage);
                
                if (percentage <= 35) {
                    cell.fill = {
                        type: 'pattern',
                        pattern: 'solid',
                        fgColor: { argb: 'FFFF6B6B' } // Red
                    };
                } else if (percentage <= 50) {
                    cell.fill = {
                        type: 'pattern',
                        pattern: 'solid',
                        fgColor: { argb: 'FFFFA500' } // Orange
                    };
                } else if (percentage <= 75) {
                    cell.fill = {
                        type: 'pattern',
                        pattern: 'solid',
                        fgColor: { argb: 'FFFFFF99' } // Yellow
                    };
                } else {
                    cell.fill = {
                        type: 'pattern',
                        pattern: 'solid',
                        fgColor: { argb: 'FF90EE90' } // Light Green
                    };
                }
            }
        }
        
        // Color code overall percentage
        const overallCell = row.getCell('overall');
        const overallPercentage = parseFloat(student.overallAttendance);
        
        if (overallPercentage <= 35) {
            overallCell.fill = {
                type: 'pattern',
                pattern: 'solid',
                fgColor: { argb: 'FFFF6B6B' } // Red
            };
        } else if (overallPercentage <= 50) {
            overallCell.fill = {
                type: 'pattern',
                pattern: 'solid',
                fgColor: { argb: 'FFFFA500' } // Orange
            };
        } else if (overallPercentage <= 75) {
            overallCell.fill = {
                type: 'pattern',
                pattern: 'solid',
                fgColor: { argb: 'FFFFFF99' } // Yellow
            };
        } else {
            overallCell.fill = {
                type: 'pattern',
                pattern: 'solid',
                fgColor: { argb: 'FF90EE90' } // Light Green
            };
        }
        
        // Color code status
        const statusCell = row.getCell('status');
        switch (student.status) {
            case 'Critical':
                statusCell.fill = {
                    type: 'pattern',
                    pattern: 'solid',
                    fgColor: { argb: 'FFFF6B6B' } // Red
                };
                break;
            case 'Below Average':
                statusCell.fill = {
                    type: 'pattern',
                    pattern: 'solid',
                    fgColor: { argb: 'FFFFA500' } // Orange
                };
                break;
            case 'Average':
                statusCell.fill = {
                    type: 'pattern',
                    pattern: 'solid',
                    fgColor: { argb: 'FF87CEEB' } // Sky Blue
                };
                break;
            case 'Good':
                statusCell.fill = {
                    type: 'pattern',
                    pattern: 'solid',
                    fgColor: { argb: 'FF90EE90' } // Light Green
                };
                break;
        }
    }

    // Save file
    let today = new Date().toDateString();
    var filename = "./XLS_FILES/attendance_sheet/attendance_sheet - " + today + " - " + owner + "(" + counter + ")" + ".xlsx";
    console.log(filename);
    
    if (fs.existsSync(filename)) {
        counter = counter + 1;
        filename = "./XLS_FILES/attendance_sheet/attendance_sheet - " + today + " - " + owner + "(" + counter + ")" + ".xlsx";
        response.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        response.setHeader("Content-Disposition", "attachment; filename=" + filename);
        await workbook.xlsx.writeFile(filename);
        return 1;
    } else {
        response.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        response.setHeader("Content-Disposition", "attachment; filename=" + filename);
        await workbook.xlsx.writeFile(filename);
        return 0;
    }
}

//Function that creates a XL file for the attendance 
async function createXlAttSheet(classes, response, owner,counter) {

    let workbook = new Excel.Workbook()

    let worksheet = workbook.addWorksheet('attendance_sheet')

    var columns = [
        { header: 'SrNo', key: 'SrNo' },
        { header: 'Rollno', key: 'Rollno', width: 10 },
        { header: 'Name', key: 'Name', width: 15 },
    ]
    for (i = 0; i < classes.length; i++) {
        columns.push({ header: classes[i].name, key: classes[i].name, width: 15 })
    }
    colSize = columns.length;
    worksheet.columns = columns
    var users = await myClassStudents(classes, classes[0].owner);

    for (k = 0; k < users.length; k++) {
        var obj = forUserClasses(users[k]._id)
        await obj.then(ob => {
            for (i = 0; i < ob.classes.length; i++) {
                var classroom = ob.classes[i]
                for (j = 0; j < classroom.studentDetails.length; j++) {
                    var student = classroom.studentDetails[j]
                    if (student && student.name && users[k] && users[k].name && student.name == users[k].name) {
                        ob.classes[i].studentDetails = student
                        break
                    }
                }
            }
            var object = {}
            object["SrNo"] = k + 1
            object["Rollno"] = users[k].rollnumber
            object["Name"] = users[k].name
            for (z = 0; z < ob.classes.length; z++) {
                var classroom = ob.classes[z]
                object[classroom.name] = classroom.studentDetails.percent
            }
            worksheet.addRow(object);

            for (var i = 1; i < colSize; i++) {
                worksheet.getRow(1).getCell(i).border = {
                    top: { style: 'thin' },
                    left: { style: 'thin' },
                    bottom: { style: 'thin' },
                    right: { style: 'thin' }
                }
            };
            const row = worksheet.getRow(k + 2);
            for (classroom of classes) {
                cellVal = row.getCell(classroom.name).value
                if (cellVal == null) {
                    row.getCell(classroom.name).value = "Not a part of class"
                    row.getCell(classroom.name).border = {
                        top: { style: 'thin' },
                        left: { style: 'thin' },
                        bottom: { style: 'thin' },
                        right: { style: 'thin' }
                    };
                    row.getCell(classroom.name).font = {
                        name: 'Arial',
                        family: 2,
                        size: 10,
                    };
                }
                else {
                    if (cellVal <= 35)
                        row.getCell(classroom.name).fill = {
                            type: 'pattern',
                            pattern: 'solid',
                            fgColor: { argb: 'FFF73131' },
                        };

                    else if (cellVal <= 50)
                        row.getCell(classroom.name).fill = {
                            type: 'pattern',
                            pattern: 'solid',
                            fgColor: { argb: 'FFFF8C00' },
                        };
                    else if (cellVal <= 75)
                        row.getCell(classroom.name).fill = {
                            type: 'pattern',
                            pattern: 'solid',
                            fgColor: { argb: 'FFFCEA28' },
                        };
                }
            }
        });

        worksheet.eachRow({ includeEmpty: true }, function (row, rowNumber) {
            row.eachCell(function (cell, colNumber) {
                cell.font = {
                    name: 'Arial',
                    family: 2,
                    bold: false,
                    size: 10,
                };
                cell.alignment = {
                    vertical: 'middle', horizontal: 'center'
                };
                if (rowNumber == 1) {
                    row.height = 20;
                    cell.font = {
                        bold: true,
                        size: 12
                    };
                }
                else {
                    for (var i = 1; i < colSize + 1; i++) {
                        row.getCell(i).border = {
                            top: { style: 'thin' },
                            left: { style: 'thin' },
                            bottom: { style: 'thin' },
                            right: { style: 'thin' }
                        };
                    }
                }
            });
        });
    }
    let today = new Date().toDateString();
    var filename = "./XLS_FILES/attendance_sheet/attendance_sheet - " + today + " - " + owner +"("+counter+")" + ".xlsx";
    console.log(filename)
    if (fs.existsSync(filename)) {
        counter=counter+1
         var filename = "./XLS_FILES/attendance_sheet/attendance_sheet - " + today + " - " + owner +"("+counter+")" + ".xlsx";
        response.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        response.setHeader("Content-Disposition", "attachment; filename=" + filename);
        await workbook.xlsx.writeFile(filename);
        return 1
    } else {
        response.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        response.setHeader("Content-Disposition", "attachment; filename=" + filename);
        await workbook.xlsx.writeFile(filename);
        return 0
    }


}

//Function which calculates the attendance of a student 
async function studentAttendance(stuId) {

    var student = await userModel.findById(stuId)

    // Get all classes the student is enrolled in, excluding archived classes
    var classes = await classModel.find({ 
        'students': student._id,
        'archived': { $ne: true }  // Exclude archived classes
    })
    
    if (classes.length === 0) {
        return -1; // Student not enrolled in any classes
    }

    var totalStuRecords = 0; // Count only Present and On Leave records
    var totalStuLecs = 0;
    
    // Check attendance for each class
    for (const classInfo of classes) {
        // Get all attendance records for this class
        const classRecords = await recordModel.find({ 'data.Class': classInfo._id.toString() });
        
        // Count student's attendance in this class
        let classAttended = 0;
        
        for (const record of classRecords) {
            // Check if student is in this record (by name or roll number)
            const nameIndex = record.data.Name ? record.data.Name.indexOf(student.name) : -1;
            const rollIndex = record.data.RollNo ? record.data.RollNo.indexOf(parseInt(student.rollnumber)) : -1;
            
            if (nameIndex !== -1 || rollIndex !== -1) {
                const index = nameIndex !== -1 ? nameIndex : rollIndex;
                const status = record.data.Status && record.data.Status[index] 
                    ? record.data.Status[index] 
                    : 'Present'; // Default to Present for legacy records
                
                if (status === 'Present' || status === 'On Leave') {
                    classAttended++;
                }
            }
            // If student not in record, they were absent (don't count)
        }
        
        totalStuRecords += classAttended;
        totalStuLecs += classRecords.length; // Use actual record count instead of totLec
    }
    
    if (totalStuLecs === 0) {
        return 0; // No lectures conducted yet
    }
    
    var attendance = ((totalStuRecords / totalStuLecs) * 100).toFixed(2).toString()
    return attendance
}

//Function to return the attendance and all the classes he/she is in 
async function forUserClasses(stuId) {

    var allClasses = []
    var student = await userModel.findById(stuId)

    // Get all classes the student is enrolled in, excluding archived classes
    var classes = await classModel.find({ 
        'students': student._id,
        'archived': { $ne: true }  // Exclude archived classes
    })
    
    if (classes.length === 0) {
        return { attendance: -1, classes: [], totalLecs: 0 };
    }

    var totalStuRecords = 0; // Count only Present and On Leave records
    var totalStuLecs = 0;
    
    // Process each class
    for (const classInfo of classes) {
        // Get class details
        var obj = forClassDeatils(classInfo._id)
        var ob = await obj
        var classroom = ob.classroom
        classroom.studentDetails = ob.stuArray
        var owner = await userModel.find({ '_id': classroom.owner })
        classroom['teacher'] = owner[0].name
        
        // Get all attendance records for this class
        const classRecords = await recordModel.find({ 'data.Class': classInfo._id.toString() });
        
        // Count student's attendance in this class
        let classAttended = 0;
        
        for (const record of classRecords) {
            // Check if student is in this record (by name or roll number)
            const nameIndex = record.data.Name ? record.data.Name.indexOf(student.name) : -1;
            const rollIndex = record.data.RollNo ? record.data.RollNo.indexOf(parseInt(student.rollnumber)) : -1;
            
            if (nameIndex !== -1 || rollIndex !== -1) {
                const index = nameIndex !== -1 ? nameIndex : rollIndex;
                const status = record.data.Status && record.data.Status[index] 
                    ? record.data.Status[index] 
                    : 'Present'; // Default to Present for legacy records
                
                if (status === 'Present' || status === 'On Leave') {
                    classAttended++;
                }
            }
            // If student not in record, they were absent (don't count)
        }
        
        totalStuRecords += classAttended;
        totalStuLecs += classRecords.length; // Use actual record count
        
        allClasses.push(classroom);
    }
    
    var attendance = totalStuLecs > 0 
        ? ((totalStuRecords / totalStuLecs) * 100).toFixed(2).toString()
        : "0";
    
    var obj = { attendance: attendance, classes: allClasses, totalLecs: totalStuRecords }

    return obj

}

async function getOwner(id) {
    var owner = await userModel.find({ '_id': id })
    var obj = { name: owner[0].name }
    return obj
}

// Function to get all lectures taken by the teacher
async function allLecTeacher(ownerId) {
    var resp = await recordModel.find({ 'owner': ownerId.toString() }); // get all attendance for this teacher
    return resp;
}

async function removeStudent(classId, studentId) {

    var students = await userModel.findById(studentId);
    var student = JSON.parse(JSON.stringify(students))

    var name = student.name;
    var del = await classModel.findOneAndUpdate({ _id: classId }, { $pull: { "students": studentId } }, { new: true })

}

async function removeAllStudent(studentId) {

    var students = await userModel.findById(studentId);
    var student = JSON.parse(JSON.stringify(students))
    console.log(student)
    var roll=student.rollnumber
    var name = student.name;
    var del = await classModel.update({},{ $pull: { "students": studentId } }, { new: true })
    var delRecords= await recordModel.update({},{$pull: {"data.Name": name, "data.RollNo":roll}}, { new: true })
    var delStudent= await userModel.findByIdAndDelete(studentId)

}

//function to check if student is already a part of class or if class with that code exists
async function forJoinClass(classCode, user) {
    var classroom = await classModel.findOne({ classCode: classCode })
    let flag = 0
    if (classroom) {
        classroom.students.map((stuId) => {
            if (stuId.equals(user._id)) {
                flag = 1
            }
        });
    }
    else {
        flag = 2
    }
    return flag
}

async function compare(query) {
    console.log('Debug - Compare function called with query:', query);

    // Convert the query date to DD/MM/YYYY format (the standard format used in modern records)
    // Query comes in as "Thu Aug 8" format, convert to "08/08/2025" (DD/MM/YYYY)
    var queryParts = query.split(' ');
    var dayName = queryParts[0]; // "Thu"
    var monthName = queryParts[1]; // "Aug" 
    var dateNum = parseInt(queryParts[2]); // 8
    
    // Convert month name to number
    const monthMap = {
        'Jan': '01', 'Feb': '02', 'Mar': '03', 'Apr': '04', 'May': '05', 'Jun': '06',
        'Jul': '07', 'Aug': '08', 'Sep': '09', 'Oct': '10', 'Nov': '11', 'Dec': '12'
    };
    
    var monthNum = monthMap[monthName];
    var paddedDate = dateNum.toString().padStart(2, '0');
    
    // DD/MM/YYYY format: day/month/year
    var ddmmFormat = `${paddedDate}/${monthNum}/2025`; // e.g., "08/08/2025" for Aug 8th
    
    console.log('Debug - Looking for date in DD/MM/YYYY format:', ddmmFormat);
    
    // Get all classes to check records for each class separately
    var allClasses = await classModel.find({});
    console.log('Debug - Found classes:', allClasses.length);
    
    var allRecords = [];
    
    // Search for modern format records for each class
    for (const classInfo of allClasses) {
        const classRecords = await recordModel.find({
            'data.Class': { $in: [classInfo._id.toString()] },
            'AttendanceRecord': { 
                "$regex": ddmmFormat.replace(/\//g, '\\/'), 
                "$options": "i" 
            }
        });
        
        console.log(`Debug - Found ${classRecords.length} records for class ${classInfo.name} on ${ddmmFormat}`);
        allRecords = allRecords.concat(classRecords);
    }
    
    console.log('Debug - Total modern format records found:', allRecords.length);
    
    if (allRecords.length > 0) {
        console.log('Debug - Sample modern records:');
        allRecords.slice(0, 3).forEach((record, index) => {
            console.log(`  ${index + 1}: ${record.AttendanceRecord} - Class: ${record.data.Class[0]}`);
        });
    }
    
    var response = JSON.parse(JSON.stringify(allRecords))
    var absentees = []

    // Process each record individually (as original logic)
    for (var record of response) {
        var classID = record.data.Class[0]
        var studentPresent = record.data.Name

        var obj = forClassDeatils(String(classID))
        var data = await obj

        var students = data.stuArray
        var studentName = []

        for (j = 0; j < students.length; j++) {
            studentName.push(students[j].name)
        }

        var a = findDeselectedItem(studentName, studentPresent)
        var b = []
        var c = []
        for (j = 0; j < students.length; j++) {
            var stu = students[j]
            for (z = 0; z < a.length; z++) {
                if (a[z] == stu.name) {
                    b.push(stu.rollnumber)
                    c.push(stu.email)
                    break
                }
            }
        }
        if (a.length == 0) {
            continue
        }
        
        // Create entry for this record
        var ob = { 'class': data.classroom.name, 'absentees': a, 'email': c, 'rollnumber': b, "date": ddmmFormat }
        absentees.push(ob)
    }
    
    // Deduplicate: Group by class and keep unique students per class
    var consolidatedAbsentees = []
    var classMap = {}
    
    for (var entry of absentees) {
        var className = entry.class
        if (!classMap[className]) {
            classMap[className] = {
                class: className,
                absentees: [],
                email: [],
                rollnumber: [],
                date: entry.date
            }
        }
        
        // Add each student only once per class
        for (var i = 0; i < entry.absentees.length; i++) {
            var studentName = entry.absentees[i]
            var studentEmail = entry.email[i]
            var studentRoll = entry.rollnumber[i]
            
            // Check if this student is already in the consolidated list for this class
            if (!classMap[className].absentees.includes(studentName)) {
                classMap[className].absentees.push(studentName)
                classMap[className].email.push(studentEmail)
                classMap[className].rollnumber.push(studentRoll)
            }
        }
    }
    
    // Convert map back to array
    for (var className in classMap) {
        if (classMap[className].absentees.length > 0) {
            consolidatedAbsentees.push(classMap[className])
        }
    }
    
    return consolidatedAbsentees
}

function findDeselectedItem(a1, a2) {

    var absent = a1.filter(e => !a2.includes(e));
    return absent
}

async function downloadXL(data, response,counterAb) {

    let workbook = new Excel.Workbook()
    let worksheet = workbook.addWorksheet('students_db')

    worksheet.columns = [
        { header: 'Name', key: 'name', width: 15 },
        { header: 'Student ID', key: 'roll', width: 12 },
        { header: 'Course', key: 'class', width: 15 },
        { header: 'Date', key: 'date', width: 15 },
        { header: 'Email', key: 'email', width: 30 }
    ]
    var l = data.length


    for (i = 0; i < l; i++) {
        var students = data[i].absentees
        var email = data[i].email
        var rollnumber = data[i].rollnumber
        for (j = 0; j < students.length; j++) {
            var obj = {}
            obj["name"] = students[j]
            obj["roll"] = String(rollnumber[j])
            obj["class"] = data[i].class
            obj["date"] = data[i].date
            obj["email"] = String(email[j])
            //console.log(obj)
            worksheet.addRow(obj)

        }
    }

    worksheet.eachRow({ includeEmpty: true }, function (row, rowNumber) {
        row.eachCell(function (cell, colNumber) {
            cell.font = {
                name: 'Arial',
                family: 2,
                bold: false,
                size: 10,
            };
            cell.alignment = {
                vertical: 'middle', horizontal: 'center'
            };
            if (rowNumber == 1) {
                row.height = 20;
                cell.font = {
                    bold: true,
                    size: 12
                };
                cell.border = {
                    top: { style: 'thin' },
                    left: { style: 'thin' },
                    bottom: { style: 'thin' },
                    right: { style: 'thin' }
                };
            }
            else {
                for (var i = 1; i < colNumber + 1; i++) {
                    row.getCell(i).border = {
                        top: { style: 'thin' },
                        left: { style: 'thin' },
                        bottom: { style: 'thin' },
                        right: { style: 'thin' }
                    };
                }
            }
        });
    });
    // Replace slashes in date for valid filename (08/08/2025 -> 08-08-2025)
    var safeDate = data[0].date.replace(/\//g, '-')
    var filename = "./XLS_FILES/absent/absent-" + safeDate + "("+counterAb+")" + ".xlsx"
    if (fs.existsSync(filename)) {
        counterAb=counterAb+1
        var filename = "./XLS_FILES/absent/absent-" + safeDate + "("+counterAb+")" + ".xlsx"
        response.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        response.setHeader("Content-Disposition", "attachment; filename=" + filename);
        await workbook.xlsx.writeFile(filename)
        return 1
    }
    else {
        response.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        response.setHeader("Content-Disposition", "attachment; filename=" + filename);
        await workbook.xlsx.writeFile(filename)
        return 0;
    }
}

async function updatestudent(editedUser, id) {
    await userModel.updateOne({ '_id': id }, editedUser)
}

// Function to check if a student is on approved leave for a specific date and class
async function isStudentOnLeave(studentId, classId, attendanceDate) {
    try {
        const date = new Date(attendanceDate);
        date.setHours(0, 0, 0, 0); // Set to start of day for accurate comparison
        
        const leave = await leaveModel.findOne({
            studentId: studentId,
            classId: classId,
            status: 'approved',
            fromDate: { $lte: date },
            toDate: { $gte: date }
        });
        
        return leave !== null;
    } catch (error) {
        console.error('Error checking leave status:', error);
        return false;
    }
}

// Function to update attendance records for approved leaves
async function updateAttendanceForApprovedLeave(leaveId) {
    try {
        const leave = await leaveModel.findById(leaveId).populate('studentId').populate('classId');
        if (!leave || leave.status !== 'approved') {
            console.log('Leave not found or not approved');
            return;
        }

        const student = leave.studentId;
        if (!student) {
            console.log('Student not found');
            return;
        }

        console.log(`Processing leave for ${student.name} (${student.rollnumber})`);
        console.log(`Leave period: ${leave.fromDate.toDateString()} to ${leave.toDate.toDateString()}`);

        // Create array of date strings for the leave period
        const leaveDates = [];
        const startDate = new Date(leave.fromDate);
        const endDate = new Date(leave.toDate);
        
        for (let d = new Date(startDate); d <= endDate; d.setDate(d.getDate() + 1)) {
            // Create multiple date format patterns to match different storage formats
            const dateObj = new Date(d);
            
            // Format 1: DD/MM/YYYY (Malaysian format)
            const day = String(dateObj.getDate()).padStart(2, '0');
            const month = String(dateObj.getMonth() + 1).padStart(2, '0');
            const year = dateObj.getFullYear();
            const ddmmyyyy = `${day}/${month}/${year}`;
            
            // Format 2: toDateString() format
            const dateString = dateObj.toDateString();
            
            leaveDates.push({
                ddmmyyyy: ddmmyyyy,
                dateString: dateString,
                dateObj: new Date(dateObj)
            });
        }
        
        console.log('Processing dates with multiple formats:', leaveDates.map(d => `${d.ddmmyyyy} / ${d.dateString}`));
        
        // Handle general leave vs class-specific leave
        if (leave.classId === null || leave.className === 'General Leave Application') {
            console.log('Processing GENERAL LEAVE - updating all enrolled classes');
            
            // Get all classes this student is enrolled in
            const studentClasses = await classModel.find({
                students: student._id
            });
            
            console.log(`Student is enrolled in ${studentClasses.length} classes`);
            
            // Update attendance for each class
            for (const classInfo of studentClasses) {
                console.log(`Updating attendance for class: ${classInfo.name}`);
                await updateAttendanceForClass(student, classInfo._id, leaveDates, classInfo.owner);
            }
            
        } else {
            console.log('Processing CLASS-SPECIFIC LEAVE');
            await updateAttendanceForClass(student, leave.classId._id, leaveDates, leave.classId.owner);
        }
        
        console.log(`Completed updating attendance records for ${student.name}'s approved leave`);
        
    } catch (error) {
        console.error('Error updating attendance for approved leave:', error);
    }
}

// Helper function to update attendance for a specific class
async function updateAttendanceForClass(student, classId, leaveDates, classOwner) {
    try {
        for (const dateInfo of leaveDates) {
            // Try multiple date patterns to find attendance records
            let attendanceRecords = [];
            
            // Pattern 1: Try DD/MM/YYYY format (e.g., "07/08/2025")
            let records1 = await recordModel.find({
                'data.Class': classId.toString(),
                AttendanceRecord: { $regex: dateInfo.ddmmyyyy.replace(/\//g, '\\/') }
            });
            
            // Pattern 2: Try toDateString format (e.g., "Thu Aug 07 2025")
            let records2 = await recordModel.find({
                'data.Class': classId.toString(),
                AttendanceRecord: { $regex: dateInfo.dateString.replace(/\s/g, '.*') }
            });
            
            // Pattern 3: Try flexible date matching
            const day = dateInfo.dateObj.getDate();
            const month = dateInfo.dateObj.getMonth() + 1;
            const year = dateInfo.dateObj.getFullYear();
            
            let records3 = await recordModel.find({
                'data.Class': classId.toString(),
                AttendanceRecord: { 
                    $regex: new RegExp(`(${String(day).padStart(2, '0')}|${day}).*${String(month).padStart(2, '0')}.*${year}`, 'i')
                }
            });
            
            // Combine all found records and remove duplicates
            const allRecords = [...records1, ...records2, ...records3];
            const uniqueRecordIds = new Set();
            attendanceRecords = allRecords.filter(record => {
                if (uniqueRecordIds.has(record._id.toString())) {
                    return false;
                }
                uniqueRecordIds.add(record._id.toString());
                return true;
            });
            
            console.log(`Found ${attendanceRecords.length} attendance records for ${dateInfo.ddmmyyyy} (${dateInfo.dateString})`);

            if (attendanceRecords.length > 0) {
                // Update existing records
                for (const record of attendanceRecords) {
                    let updated = false;
                    
                    console.log(`Processing existing record: ${record.AttendanceRecord}`);
                    console.log(`Current Names: ${JSON.stringify(record.data.Name)}`);
                    console.log(`Current Roll Numbers: ${JSON.stringify(record.data.RollNo)}`);
                    
                    // Check if student is already in the record
                    const nameIndex = record.data.Name ? record.data.Name.indexOf(student.name) : -1;
                    const rollIndex = record.data.RollNo ? record.data.RollNo.indexOf(parseInt(student.rollnumber)) : -1;
                    
                    if (nameIndex !== -1 || rollIndex !== -1) {
                        // Student exists in record - update status to "On Leave"
                        const index = nameIndex !== -1 ? nameIndex : rollIndex;
                        
                        // Ensure arrays exist
                        if (!record.data.Status) {
                            record.data.Status = new Array(record.data.Name.length).fill('Present');
                        }
                        if (!record.data.Time) {
                            record.data.Time = new Array(record.data.Name.length).fill('-');
                        }
                        
                        // Update status
                        if (nameIndex !== -1) {
                            record.data.Status[nameIndex] = 'On Leave';
                            record.data.Time[nameIndex] = 'On Leave';
                        } else {
                            record.data.Status[rollIndex] = 'On Leave';
                            record.data.Time[rollIndex] = 'On Leave';
                        }
                        
                        updated = true;
                        console.log(`Updated existing entry for ${student.name} to "On Leave" on ${record.AttendanceRecord}`);
                    } else {
                        // Student not in record - add them with "On Leave" status
                        // This handles the case where attendance was taken but student was absent/not detected
                        if (!record.data.Name) record.data.Name = [];
                        if (!record.data.RollNo) record.data.RollNo = [];
                        if (!record.data.Time) record.data.Time = [];
                        if (!record.data.Status) record.data.Status = [];
                        
                        record.data.Name.push(student.name);
                        record.data.RollNo.push(parseInt(student.rollnumber));
                        record.data.Time.push('On Leave');
                        record.data.Status.push('On Leave');
                        
                        updated = true;
                        console.log(`Added ${student.name} to existing attendance record with "On Leave" status on ${record.AttendanceRecord}`);
                    }
                    
                    if (updated) {
                        await record.save();
                        console.log(`Saved attendance record for ${record.AttendanceRecord}`);
                    }
                }
            } else {
                // No attendance record exists for this date - this means no class was conducted
                console.log(`No attendance record found for ${dateInfo.ddmmyyyy} (${dateInfo.dateString}) - no class was conducted on this date`);
                console.log(`Skipping attendance creation as no actual class took place`);
                // Don't create new attendance records for dates when no class was held
            }
        }
    } catch (error) {
        console.error(`Error updating attendance for class ${classId}:`, error);
    }
}

// Function to update all existing attendance records when a leave is approved
async function updateExistingAttendanceForLeave(studentId, classId, fromDate, toDate) {
    try {
        const student = await userModel.findById(studentId);
        if (!student) {
            console.log('Student not found');
            return;
        }

        console.log(`Updating existing attendance for ${student.name} (${student.rollnumber})`);
        console.log(`Period: ${fromDate.toDateString()} to ${toDate.toDateString()}`);

        // Create array of date strings for the leave period
        const leaveDates = [];
        for (let d = new Date(fromDate); d <= toDate; d.setDate(d.getDate() + 1)) {
            leaveDates.push(d.toDateString());
        }
        
        // Find all attendance records for this class within the leave period
        const attendanceRecords = await recordModel.find({
            'data.Class': classId.toString(),
            AttendanceRecord: { $in: leaveDates }
        });

        console.log(`Found ${attendanceRecords.length} existing attendance records to update`);

        let updatedCount = 0;
        
        // Update each attendance record
        for (const record of attendanceRecords) {
            let updated = false;
            
            // Check if student is already in the attendance record
            const nameIndex = record.data.Name ? record.data.Name.indexOf(student.name) : -1;
            const rollIndex = record.data.RollNo ? record.data.RollNo.indexOf(parseInt(student.rollnumber)) : -1;
            
            if (nameIndex !== -1 || rollIndex !== -1) {
                // Student is already in attendance record - update status to "On Leave"
                const index = nameIndex !== -1 ? nameIndex : rollIndex;
                
                // Ensure Status array exists and has correct length
                if (!record.data.Status) {
                    record.data.Status = new Array(record.data.Name ? record.data.Name.length : record.data.RollNo.length).fill('Present');
                }
                if (!record.data.Time) {
                    record.data.Time = new Array(record.data.Name ? record.data.Name.length : record.data.RollNo.length).fill('-');
                }
                
                // Update status to "On Leave"
                if (nameIndex !== -1) {
                    record.data.Status[nameIndex] = 'On Leave';
                    record.data.Time[nameIndex] = 'On Leave';
                } else {
                    record.data.Status[rollIndex] = 'On Leave';
                    record.data.Time[rollIndex] = 'On Leave';
                }
                
                updated = true;
                console.log(`Updated ${record.AttendanceRecord}: ${student.name} marked as "On Leave"`);
            } else {
                // Student is not in attendance record - add them with "On Leave" status
                if (!record.data.Name) record.data.Name = [];
                if (!record.data.RollNo) record.data.RollNo = [];
                if (!record.data.Time) record.data.Time = [];
                if (!record.data.Status) record.data.Status = [];
                
                record.data.Name.push(student.name);
                record.data.RollNo.push(parseInt(student.rollnumber));
                record.data.Time.push('On Leave');
                record.data.Status.push('On Leave');
                
                updated = true;
                console.log(`Added ${record.AttendanceRecord}: ${student.name} added as "On Leave"`);
            }
            
            if (updated) {
                await record.save();
                updatedCount++;
            }
        }
        
        console.log(`Successfully updated ${updatedCount} attendance records for approved leave`);
        return updatedCount;
        
    } catch (error) {
        console.error('Error updating existing attendance for leave:', error);
        return 0;
    }
}

// Function to check and automatically add students on approved leave to new attendance records
async function addStudentsOnLeaveToNewRecord(classId, attendanceDate, attendanceRecord) {
    try {
        const date = new Date(attendanceDate);
        date.setHours(0, 0, 0, 0);

        // Find all approved leaves for this class on this date (both class-specific and general leaves)
        const classSpecificLeaves = await leaveModel.find({
            classId: classId,
            status: 'approved',
            fromDate: { $lte: date },
            toDate: { $gte: date }
        }).populate('studentId');

        // Find general leaves (classId is null or className is 'General Leave Application')
        const generalLeaves = await leaveModel.find({
            $or: [
                { classId: null },
                { className: 'General Leave Application' }
            ],
            status: 'approved',
            fromDate: { $lte: date },
            toDate: { $gte: date }
        }).populate('studentId');

        // Get all students enrolled in this class to check if they have general leave
        const classInfo = await classModel.findById(classId);
        if (!classInfo) return attendanceRecord;

        const allLeaves = [...classSpecificLeaves];
        
        // Filter general leaves to only include students enrolled in this class
        for (const leave of generalLeaves) {
            if (leave.studentId && classInfo.students.includes(leave.studentId._id)) {
                allLeaves.push(leave);
            }
        }

        console.log(`Found ${allLeaves.length} approved leaves for ${attendanceDate}`);

        // Initialize arrays if they don't exist
        if (!attendanceRecord.data.Name) attendanceRecord.data.Name = [];
        if (!attendanceRecord.data.RollNo) attendanceRecord.data.RollNo = [];
        if (!attendanceRecord.data.Time) attendanceRecord.data.Time = [];
        if (!attendanceRecord.data.Status) attendanceRecord.data.Status = [];

        // Add each student on approved leave
        for (const leave of allLeaves) {
            const student = leave.studentId;
            if (!student) continue;

            // Check if student is already in the attendance record
            const isAlreadyPresent = attendanceRecord.data.Name.includes(student.name) ||
                                   attendanceRecord.data.RollNo.includes(parseInt(student.rollnumber));

            if (!isAlreadyPresent) {
                // Add student to attendance with "On Leave" status
                attendanceRecord.data.Name.push(student.name);
                attendanceRecord.data.RollNo.push(parseInt(student.rollnumber));
                attendanceRecord.data.Time.push('On Leave');
                attendanceRecord.data.Status.push('On Leave');

                console.log(`Auto-added ${student.name} (${student.rollnumber}) as "On Leave" for ${attendanceDate}`);
            } else {
                // Student is already present, update their status to "On Leave" if not already
                const nameIndex = attendanceRecord.data.Name.indexOf(student.name);
                const rollIndex = attendanceRecord.data.RollNo.indexOf(parseInt(student.rollnumber));
                const index = nameIndex !== -1 ? nameIndex : rollIndex;
                
                if (index !== -1 && attendanceRecord.data.Status[index] !== 'On Leave') {
                    attendanceRecord.data.Status[index] = 'On Leave';
                    attendanceRecord.data.Time[index] = 'On Leave';
                    console.log(`Updated ${student.name} status to "On Leave" for ${attendanceDate}`);
                }
            }
        }

        return attendanceRecord;
        
    } catch (error) {
        console.error('Error adding students on leave to attendance record:', error);
        return attendanceRecord;
    }
}

// Function to check and mark students on leave during attendance recording
async function markStudentsOnLeave(classId, attendanceDate) {
    try {
        const classInfo = await classModel.findById(classId);
        if (!classInfo) {
            return;
        }

        const date = new Date(attendanceDate);
        date.setHours(0, 0, 0, 0);

        // Find all approved leaves for this class on this date
        const approvedLeaves = await leaveModel.find({
            classId: classId,
            status: 'approved',
            fromDate: { $lte: date },
            toDate: { $gte: date }
        }).populate('studentId');

        // Get the attendance record for this date and class
        const attendanceRecord = await recordModel.findOne({
            'data.Class': classId.toString(),
            AttendanceRecord: attendanceDate
        });

        if (!attendanceRecord) {
            return; // No attendance record exists yet
        }

        // Mark each student on approved leave
        for (const leave of approvedLeaves) {
            const student = leave.studentId;
            if (!student) continue;

            // Check if student is already marked as present
            const isAlreadyPresent = (attendanceRecord.data.Name && attendanceRecord.data.Name.includes(student.name)) ||
                                   (attendanceRecord.data.RollNo && attendanceRecord.data.RollNo.includes(parseInt(student.rollnumber)));

            if (!isAlreadyPresent) {
                // Add student to attendance with "On Leave" status
                if (!attendanceRecord.data.Name) attendanceRecord.data.Name = [];
                if (!attendanceRecord.data.RollNo) attendanceRecord.data.RollNo = [];
                if (!attendanceRecord.data.Time) attendanceRecord.data.Time = [];
                if (!attendanceRecord.data.Status) attendanceRecord.data.Status = [];

                attendanceRecord.data.Name.push(student.name);
                attendanceRecord.data.RollNo.push(parseInt(student.rollnumber));
                attendanceRecord.data.Time.push('On Leave');
                attendanceRecord.data.Status.push('On Leave');

                console.log(`Marked ${student.name} (${student.rollnumber}) as On Leave for ${attendanceDate}`);
            }
        }

        await attendanceRecord.save();
        
    } catch (error) {
        console.error('Error marking students on leave:', error);
    }
}

// Timetable Management Functions

// Function to get all timetable entries for a specific week
async function getTimetableByWeek(startDate, endDate, teacherId = null, classId = null) {
    try {
        let query = {
            date: {
                $gte: new Date(startDate),
                $lte: new Date(endDate)
            },
            isActive: true
        };
        
        if (teacherId) {
            query.teacherId = teacherId;
        }
        
        if (classId) {
            query.classId = classId;
        }
        
        // Use TimetableSlot model instead of the old timetableModel
        const timetableEntries = await TimetableSlot.find(query)
            .populate('teacherId', 'name email')
            .populate('classId', 'name classCode')
            .sort({ date: 1, startTime: 1 });
            
        return timetableEntries;
    } catch (error) {
        console.error('Error fetching timetable:', error);
        return [];
    }
}

// Function to get timetable for a specific date
async function getTimetableByDate(date, teacherId = null, classId = null) {
    try {
        let query = {
            date: {
                $gte: new Date(date + 'T00:00:00.000Z'),
                $lte: new Date(date + 'T23:59:59.999Z')
            },
            isActive: true
        };
        
        if (teacherId) {
            query.teacherId = teacherId;
        }
        
        if (classId) {
            query.classId = classId;
        }
        
        // Use TimetableSlot model instead of the old timetableModel
        const timetableEntries = await TimetableSlot.find(query)
            .populate('teacherId', 'name email')
            .populate('classId', 'name classCode')
            .sort({ startTime: 1 });
            
        return timetableEntries;
    } catch (error) {
        console.error('Error fetching timetable by date:', error);
        return [];
    }
}

// Function to create a new timetable entry
async function createTimetableEntry(entryData) {
    try {
        // Check for conflicts
        const conflictingEntry = await timetableModel.findOne({
            date: entryData.date,
            teacherId: entryData.teacherId,
            $or: [
                {
                    startTime: { $lte: entryData.startTime },
                    endTime: { $gt: entryData.startTime }
                },
                {
                    startTime: { $lt: entryData.endTime },
                    endTime: { $gte: entryData.endTime }
                }
            ],
            isActive: true
        });
        
        if (conflictingEntry) {
            throw new Error('Time slot conflict detected');
        }
        
        const newEntry = new timetableModel(entryData);
        await newEntry.save();
        return newEntry;
    } catch (error) {
        console.error('Error creating timetable entry:', error);
        throw error;
    }
}

// Function to update a timetable entry
async function updateTimetableEntry(entryId, updateData) {
    try {
        const updatedEntry = await timetableModel.findByIdAndUpdate(
            entryId,
            updateData,
            { new: true }
        ).populate('teacherId', 'name email').populate('classId', 'name classCode');
        
        return updatedEntry;
    } catch (error) {
        console.error('Error updating timetable entry:', error);
        throw error;
    }
}

// Function to delete a timetable entry (soft delete)
async function deleteTimetableEntry(entryId) {
    try {
        const deletedEntry = await timetableModel.findByIdAndUpdate(
            entryId,
            { isActive: false },
            { new: true }
        );
        
        return deletedEntry;
    } catch (error) {
        console.error('Error deleting timetable entry:', error);
        throw error;
    }
}

// Function to get available time slots for a teacher on a specific date
async function getAvailableTimeSlots(teacherId, date) {
    try {
        const existingSlots = await timetableModel.find({
            teacherId: teacherId,
            date: {
                $gte: new Date(date + 'T00:00:00.000Z'),
                $lte: new Date(date + 'T23:59:59.999Z')
            },
            isActive: true
        }).sort({ startTime: 1 });
        
        return existingSlots;
    } catch (error) {
        console.error('Error fetching available time slots:', error);
        return [];
    }
}

// Function to get timetable statistics
async function getTimetableStats(teacherId = null, classId = null) {
    try {
        let matchQuery = { isActive: true };
        
        if (teacherId) {
            matchQuery.teacherId = mongoose.Types.ObjectId(teacherId);
        }
        
        if (classId) {
            matchQuery.classId = mongoose.Types.ObjectId(classId);
        }
        
        const stats = await timetableModel.aggregate([
            { $match: matchQuery },
            {
                $group: {
                    _id: null,
                    totalSlots: { $sum: 1 },
                    lectureCount: {
                        $sum: { $cond: [{ $eq: ["$type", "Lecture"] }, 1, 0] }
                    },
                    tutorialCount: {
                        $sum: { $cond: [{ $eq: ["$type", "Tutorial"] }, 1, 0] }
                    },
                    labCount: {
                        $sum: { $cond: [{ $eq: ["$type", "Lab"] }, 1, 0] }
                    }
                }
            }
        ]);
        
        return stats.length > 0 ? stats[0] : {
            totalSlots: 0,
            lectureCount: 0,
            tutorialCount: 0,
            labCount: 0
        };
    } catch (error) {
        console.error('Error fetching timetable stats:', error);
        return null;
    }
}

// Enhanced Timetable Management Functions

// Function to create a new timetable for a programme/semester
async function createTimetableForProgramme(timetableData) {
    try {
        // Handle fixed programme IDs
        let programmeInfo;
        if (timetableData.programmeId === 'rsw') {
            programmeInfo = { programmeCode: 'RSW', programmeName: 'Bachelor of Software Engineering (Honours)' };
        } else if (timetableData.programmeId === 'rds') {
            programmeInfo = { programmeCode: 'RDS', programmeName: 'Bachelor in Data Science (Honours)' };
        } else if (timetableData.programmeId === 'rsd') {
            programmeInfo = { programmeCode: 'RSD', programmeName: 'Bachelor of Information Technology (Honours) in Software Systems Development' };
        } else if (timetableData.programmeId === 'rit') {
            programmeInfo = { programmeCode: 'RIT', programmeName: 'Bachelor of Information Technology (Honours) in Internet Technology' };
        } else {
            throw new Error('Invalid programme selection');
        }
        
        // Handle fixed semester IDs
        let semesterInfo;
        if (timetableData.semesterId === 'semester1') {
            semesterInfo = { semesterNumber: 1, semesterType: 'Long', totalWeeks: 14 };
        } else if (timetableData.semesterId === 'semester2') {
            semesterInfo = { semesterNumber: 2, semesterType: 'Short', totalWeeks: 7 };
        } else if (timetableData.semesterId === 'semester3') {
            semesterInfo = { semesterNumber: 3, semesterType: 'Long', totalWeeks: 14 };
        } else {
            throw new Error('Invalid semester selection');
        }
        
        const timetableCode = `${programmeInfo.programmeCode}_S${semesterInfo.semesterNumber}_${timetableData.academicYear.replace('/', '')}`;
        
        const newTimetable = new Timetable({
            programmeId: timetableData.programmeId,
            semesterId: timetableData.semesterId,
            academicYear: timetableData.academicYear,
            createdBy: timetableData.createdBy,
            timetableCode,
            // Store programme info directly in the timetable
            programmeCode: programmeInfo.programmeCode,
            programmeName: programmeInfo.programmeName,
            // Store semester info directly in the timetable
            semesterNumber: semesterInfo.semesterNumber,
            semesterType: semesterInfo.semesterType,
            totalWeeks: semesterInfo.totalWeeks
        });
        
        await newTimetable.save();
        return newTimetable;
    } catch (error) {
        console.error('Error creating timetable:', error);
        throw error;
    }
}

// Function to get all programmes
async function getAllProgrammes() {
    try {
        // Return fixed programmes list
        return [
            {
                _id: 'rsw',
                programmeCode: 'RSW',
                programmeName: 'Bachelor of Software Engineering (Honours)',
                fullName: 'Bachelor of Software Engineering (Honours) (RSW)',
                isActive: true
            },
            {
                _id: 'rds',
                programmeCode: 'RDS', 
                programmeName: 'Bachelor in Data Science (Honours)',
                fullName: 'Bachelor in Data Science (Honours) (RDS)',
                isActive: true
            },
            {
                _id: 'rsd',
                programmeCode: 'RSD',
                programmeName: 'Bachelor of Information Technology (Honours) in Software Systems Development',
                fullName: 'Bachelor of Information Technology (Honours) in Software Systems Development (RSD)',
                isActive: true
            },
            {
                _id: 'rit',
                programmeCode: 'RIT',
                programmeName: 'Bachelor of Information Technology (Honours) in Internet Technology', 
                fullName: 'Bachelor of Information Technology (Honours) in Internet Technology (RIT)',
                isActive: true
            }
        ];
    } catch (error) {
        console.error('Error fetching programmes:', error);
        return [];
    }
}

// Function to get semesters for a programme - Fixed 3 semesters
async function getSemestersByProgramme(programmeId) {
    try {
        // Return fixed 3 semesters regardless of programme
        return [
            {
                _id: 'semester1',
                semesterNumber: 1,
                semesterType: 'Long',
                totalWeeks: 14,
                programmeId: programmeId,
                isActive: true
            },
            {
                _id: 'semester2', 
                semesterNumber: 2,
                semesterType: 'Short',
                totalWeeks: 7,
                programmeId: programmeId,
                isActive: true
            },
            {
                _id: 'semester3',
                semesterNumber: 3,
                semesterType: 'Long', 
                totalWeeks: 14,
                programmeId: programmeId,
                isActive: true
            }
        ];
    } catch (error) {
        console.error('Error fetching semesters:', error);
        return [];
    }
}

// Function to get all timetables
async function getAllTimetables() {
    try {
        return await Timetable.find({ isActive: true })
            .sort({ createdAt: -1 });
    } catch (error) {
        console.error('Error fetching timetables:', error);
        return [];
    }
}

// Function to create slots for a week and make them recurring
async function createRecurringSlots(timetableId, weekNumber, slots) {
    try {
        const timetable = await Timetable.findById(timetableId);
        if (!timetable) {
            throw new Error('Timetable not found');
        }
        
        const totalWeeks = timetable.totalWeeks;
        const createdSlots = [];
        const errors = [];
        const clashDetails = [];
        
        // Validate and check clashes for all slots first
        for (let i = 0; i < slots.length; i++) {
            const slot = slots[i];
            
            // Calculate the date for this slot
            let slotDate;
            if (slot.date) {
                slotDate = new Date(slot.date);
            } else {
                // Calculate date based on week number and day
                const currentYear = new Date().getFullYear();
                const currentMonth = new Date().getMonth(); // 0-based
                const academicYear = currentMonth < 8 ? currentYear - 1 : currentYear;
                let startDate = new Date(academicYear, 8, 1); // September 1st
                
                // Ensure we start from a Monday
                const dayOfWeekStart = startDate.getDay();
                const daysToMonday = dayOfWeekStart === 0 ? 1 : (8 - dayOfWeekStart) % 7;
                if (daysToMonday > 0) {
                    startDate.setDate(startDate.getDate() + daysToMonday);
                }
                
                // Calculate the actual date for this slot
                const dayNames = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
                const dayIndex = dayNames.indexOf(slot.dayOfWeek || 'Monday');
                const daysFromStart = (weekNumber - 1) * 7 + dayIndex;
                slotDate = new Date(startDate);
                slotDate.setDate(startDate.getDate() + daysFromStart);
            }

            // Validate time range (9 AM to 8 PM)
            const timeValidation = validateTimeRange(slot.startTime, slot.endTime);
            if (!timeValidation.valid) {
                errors.push(`Slot ${i + 1} "${slot.subject}": ${timeValidation.error}`);
                continue;
            }

            // Check for clashes with existing slots in database
            const clashValidation = await checkSlotClash(slotDate, slot.startTime, slot.endTime, slot.location);
            if (clashValidation.hasClash) {
                clashDetails.push({
                    slotIndex: i,
                    subject: slot.subject,
                    message: clashValidation.message,
                    clashingSlots: clashValidation.clashingSlots
                });
                continue;
            }

            // Check for clashes with other slots in the current batch
            for (let j = i + 1; j < slots.length; j++) {
                const otherSlot = slots[j];
                
                // Calculate date for the other slot
                let otherSlotDate;
                if (otherSlot.date) {
                    otherSlotDate = new Date(otherSlot.date);
                } else {
                    const currentYear = new Date().getFullYear();
                    const currentMonth = new Date().getMonth();
                    const academicYear = currentMonth < 8 ? currentYear - 1 : currentYear;
                    let startDate = new Date(academicYear, 8, 1);
                    
                    const dayOfWeekStart = startDate.getDay();
                    const daysToMonday = dayOfWeekStart === 0 ? 1 : (8 - dayOfWeekStart) % 7;
                    if (daysToMonday > 0) {
                        startDate.setDate(startDate.getDate() + daysToMonday);
                    }
                    
                    const dayNames = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
                    const dayIndex = dayNames.indexOf(otherSlot.dayOfWeek || 'Monday');
                    const daysFromStart = (weekNumber - 1) * 7 + dayIndex;
                    otherSlotDate = new Date(startDate);
                    otherSlotDate.setDate(startDate.getDate() + daysFromStart);
                }

                // Check if slots are on the same date and location
                if (slotDate.toDateString() === otherSlotDate.toDateString() && 
                    slot.location === otherSlot.location) {
                    
                    // Parse time strings to get total minutes for comparison
                    const parseTime = (timeString) => {
                        const [hours, minutes] = timeString.split(':').map(Number);
                        return hours * 60 + minutes;
                    };

                    const slot1StartMinutes = parseTime(slot.startTime);
                    const slot1EndMinutes = parseTime(slot.endTime);
                    const slot2StartMinutes = parseTime(otherSlot.startTime);
                    const slot2EndMinutes = parseTime(otherSlot.endTime);

                    // Check if times overlap (adjacent slots should not clash)
                    const hasOverlap = (
                        (slot1StartMinutes < slot2EndMinutes && slot1EndMinutes > slot2StartMinutes)
                    );

                    if (hasOverlap) {
                        const formatTime = (timeStr) => {
                            const [hours, minutes] = timeStr.split(':');
                            const hour12 = parseInt(hours) % 12 || 12;
                            const ampm = parseInt(hours) >= 12 ? 'PM' : 'AM';
                            return `${hour12}:${minutes} ${ampm}`;
                        };

                        const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
                        const dayOfWeek = dayNames[slotDate.getDay()];
                        const dateStr = slotDate.toISOString().split('T')[0];

                        clashDetails.push({
                            slotIndex: i,
                            subject: slot.subject,
                            message: `clashes with Slot ${j + 1} "${otherSlot.subject}" on ${dayOfWeek} (${dateStr}) from ${formatTime(otherSlot.startTime)} to ${formatTime(otherSlot.endTime)} at ${otherSlot.location}`,
                            clashingSlots: []
                        });
                        break; // Stop checking other slots once we find a clash
                    }
                }
            }
        }
        
        // If there are validation errors, throw them all at once
        if (errors.length > 0) {
            throw new Error(`Validation errors:\n${errors.join('\n')}`);
        }
        
        // If there are clashes, throw detailed clash information
        if (clashDetails.length > 0) {
            const clashMessages = clashDetails.map(clash => 
                `Slot ${clash.slotIndex + 1} "${clash.subject}": ${clash.message}`
            );
            throw new Error(`Slot clashes detected:\n${clashMessages.join('\n')}`);
        }
        
        // If all validations pass, create the slots for the specified week
        for (const slot of slots) {
            // Calculate the date for this slot (same logic as above)
            let slotDate;
            if (slot.date) {
                slotDate = new Date(slot.date);
            } else {
                const currentYear = new Date().getFullYear();
                const currentMonth = new Date().getMonth();
                const academicYear = currentMonth < 8 ? currentYear - 1 : currentYear;
                let startDate = new Date(academicYear, 8, 1);
                
                const dayOfWeekStart = startDate.getDay();
                const daysToMonday = dayOfWeekStart === 0 ? 1 : (8 - dayOfWeekStart) % 7;
                if (daysToMonday > 0) {
                    startDate.setDate(startDate.getDate() + daysToMonday);
                }
                
                const dayNames = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
                const dayIndex = dayNames.indexOf(slot.dayOfWeek || 'Monday');
                const daysFromStart = (weekNumber - 1) * 7 + dayIndex;
                slotDate = new Date(startDate);
                slotDate.setDate(startDate.getDate() + daysFromStart);
            }
            
            const dateStr = slotDate.toISOString().split('T')[0].replace(/-/g, '');
            const timeStr = slot.startTime.replace(':', '');
            // Include location in slotId to make it unique when multiple slots have same time
            const locationStr = slot.location.replace(/[^a-zA-Z0-9]/g, ''); // Remove special characters
            const slotId = `${timetableId}_W${weekNumber}_${dateStr}_${timeStr}_${locationStr}`;
            
            const newSlot = new TimetableSlot({
                ...slot,
                timetableId,
                weekNumber,
                slotId,
                date: slotDate,
                dayOfWeek: slot.dayOfWeek || 'Monday'
            });
            
            await newSlot.save();
            createdSlots.push(newSlot);
        }
        
        // If recurring is enabled, create for other weeks
        if (weekNumber === 1) { // Only create recurring from week 1
            const recurringErrors = [];
            const recurringClashDetails = [];
            
            // First, validate all recurring slots for clash detection
            for (let week = 2; week <= totalWeeks; week++) {
                for (let i = 0; i < slots.length; i++) {
                    const slot = slots[i];
                    if (slot.isRecurring !== false) {
                        // Calculate the date for this week using the same logic as above
                        let originalDate;
                        if (slot.date) {
                            originalDate = new Date(slot.date);
                        } else {
                            // Calculate the original Week 1 date first
                            const currentYear = new Date().getFullYear();
                            const currentMonth = new Date().getMonth();
                            const academicYear = currentMonth < 8 ? currentYear - 1 : currentYear;
                            let startDate = new Date(academicYear, 8, 1);
                            
                            const dayOfWeekStart = startDate.getDay();
                            const daysToMonday = dayOfWeekStart === 0 ? 1 : (8 - dayOfWeekStart) % 7;
                            if (daysToMonday > 0) {
                                startDate.setDate(startDate.getDate() + daysToMonday);
                            }
                            
                            const dayNames = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
                            const dayIndex = dayNames.indexOf(slot.dayOfWeek || 'Monday');
                            const daysFromStart = (1 - 1) * 7 + dayIndex; // Week 1 base
                            originalDate = new Date(startDate);
                            originalDate.setDate(startDate.getDate() + daysFromStart);
                        }
                        
                        const newDate = new Date(originalDate);
                        newDate.setDate(originalDate.getDate() + ((week - 1) * 7));

                        // Check for slot clashes in this week
                        const clashValidation = await checkSlotClash(newDate, slot.startTime, slot.endTime, slot.location);
                        if (clashValidation.hasClash) {
                            recurringClashDetails.push({
                                week: week,
                                slotIndex: i,
                                subject: slot.subject,
                                message: clashValidation.message,
                                clashingSlots: clashValidation.clashingSlots
                            });
                        }
                    }
                }
            }
            
            // If there are recurring clashes, throw detailed clash information
            if (recurringClashDetails.length > 0) {
                const clashMessages = recurringClashDetails.map(clash => 
                    `Week ${clash.week} - Slot ${clash.slotIndex + 1} "${clash.subject}": ${clash.message}`
                );
                throw new Error(`Recurring slot clashes detected:\n${clashMessages.join('\n')}`);
            }
            
            // If all recurring validations pass, create the recurring slots
            for (let week = 2; week <= totalWeeks; week++) {
                for (const slot of slots) {
                    if (slot.isRecurring !== false) {
                        // Calculate the date for this week using the same logic as above
                        let originalDate;
                        if (slot.date) {
                            originalDate = new Date(slot.date);
                        } else {
                            // Calculate the original Week 1 date first
                            const currentYear = new Date().getFullYear();
                            const currentMonth = new Date().getMonth();
                            const academicYear = currentMonth < 8 ? currentYear - 1 : currentYear;
                            let startDate = new Date(academicYear, 8, 1);
                            
                            const dayOfWeekStart = startDate.getDay();
                            const daysToMonday = dayOfWeekStart === 0 ? 1 : (8 - dayOfWeekStart) % 7;
                            if (daysToMonday > 0) {
                                startDate.setDate(startDate.getDate() + daysToMonday);
                            }
                            
                            const dayNames = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
                            const dayIndex = dayNames.indexOf(slot.dayOfWeek || 'Monday');
                            const daysFromStart = (1 - 1) * 7 + dayIndex; // Week 1 base
                            originalDate = new Date(startDate);
                            originalDate.setDate(startDate.getDate() + daysFromStart);
                        }
                        
                        const newDate = new Date(originalDate);
                        newDate.setDate(originalDate.getDate() + ((week - 1) * 7));
                        
                        // Generate unique slotId for this week
                        const dateStr = newDate.toISOString().split('T')[0].replace(/-/g, '');
                        const timeStr = slot.startTime.replace(':', '');
                        // Include location in slotId to make it unique when multiple slots have same time
                        const locationStr = slot.location.replace(/[^a-zA-Z0-9]/g, ''); // Remove special characters
                        const slotId = `${timetableId}_W${week}_${dateStr}_${timeStr}_${locationStr}`;
                        
                        const recurringSlot = new TimetableSlot({
                            ...slot,
                            timetableId,
                            weekNumber: week,
                            slotId,
                            date: newDate,
                            dayOfWeek: slot.dayOfWeek || 'Monday'
                        });
                        
                        await recurringSlot.save();
                        createdSlots.push(recurringSlot);
                    }
                }
            }
        }
        
        return createdSlots;
    } catch (error) {
        console.error('Error creating recurring slots:', error);
        throw error;
    }
}

// Function to get timetable slots by timetable and week
async function getTimetableSlots(timetableId, weekNumber = null) {
    try {
        console.log('getTimetableSlots called with:', { timetableId, weekNumber });
        
        // Ensure timetableId is properly converted to ObjectId if it's a string
        const mongoose = require('mongoose');
        let queryTimetableId = timetableId;
        if (typeof timetableId === 'string') {
            try {
                queryTimetableId = new mongoose.Types.ObjectId(timetableId);
            } catch (conversionError) {
                console.error('Error converting timetableId to ObjectId:', conversionError);
                return [];
            }
        }
        
        let query = { timetableId: queryTimetableId, isActive: true };
        if (weekNumber) {
            query.weekNumber = parseInt(weekNumber);
        }
        
        console.log('Query being executed:', query);
        
        const results = await TimetableSlot.find(query)
            .sort({ weekNumber: 1, date: 1, startTime: 1 });
            
        console.log(`Found ${results.length} slots for query:`, query);
        
        return results;
    } catch (error) {
        console.error('Error fetching timetable slots:', error);
        return [];
    }
}

// Function to get a timetable slot by slotId
async function getTimetableSlotBySlotId(slotId) {
    try {
        const slot = await TimetableSlot.findOne({ slotId: slotId })
            .populate('teacherId', 'name email')
            .populate('classId', 'name classCode');
        
        return slot;
    } catch (error) {
        console.error('Error fetching timetable slot by slotId:', error);
        throw error;
    }
}

// Function to get a timetable slot by ID
async function getTimetableSlotById(slotId) {
    try {
        const slot = await TimetableSlot.findById(slotId)
            .populate('teacherId', 'name email')
            .populate('classId', 'name classCode');
        
        return slot;
    } catch (error) {
        console.error('Error fetching timetable slot:', error);
        throw error;
    }
}

// Function to get a timetable by ID
async function getTimetableById(timetableId) {
    try {
        const timetable = await Timetable.findById(timetableId);
        return timetable;
    } catch (error) {
        console.error('Error fetching timetable by ID:', error);
        throw error;
    }
}
// Function to check for slot clashes
async function checkSlotClash(date, startTime, endTime, location, excludeSlotId = null) {
  try {
    // Parse time strings to get total minutes for comparison
    const parseTime = (timeString) => {
      const [hours, minutes] = timeString.split(':').map(Number);
      return hours * 60 + minutes;
    };

    const newStartMinutes = parseTime(startTime);
    const newEndMinutes = parseTime(endTime);

    // Convert date to start and end of day for query
    const queryDate = new Date(date);
    const startOfDay = new Date(queryDate);
    startOfDay.setHours(0, 0, 0, 0);
    const endOfDay = new Date(queryDate);
    endOfDay.setHours(23, 59, 59, 999);

    // Find all active slots on the same date and location
    const query = {
      date: {
        $gte: startOfDay,
        $lt: endOfDay
      },
      location: location,
      isActive: true
    };

    // Exclude the slot being edited
    if (excludeSlotId) {
      query._id = { $ne: excludeSlotId };
    }

    const existingSlots = await TimetableSlot.find(query);

    // Check for time overlap with existing slots
    for (const existingSlot of existingSlots) {
      const existingStartMinutes = parseTime(existingSlot.startTime);
      const existingEndMinutes = parseTime(existingSlot.endTime);

      // Check if times overlap:
      // Two time ranges overlap if one starts before the other ends AND one ends after the other starts
      // Adjacent slots (where one ends exactly when another starts) should NOT be considered overlapping
      const hasOverlap = (
        (newStartMinutes < existingEndMinutes && newEndMinutes > existingStartMinutes)
      );

      if (hasOverlap) {
        const formatTime = (timeStr) => {
          const [hours, minutes] = timeStr.split(':');
          const hour12 = parseInt(hours) % 12 || 12;
          const ampm = parseInt(hours) >= 12 ? 'PM' : 'AM';
          return `${hour12}:${minutes} ${ampm}`;
        };

        const existingDate = existingSlot.date.toISOString().split('T')[0];
        const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
        const dayOfWeek = dayNames[existingSlot.date.getDay()];

        return {
          hasClash: true,
          message: `Time slot clashes with existing slot: ${existingSlot.subject} on ${dayOfWeek} (${existingDate}) from ${formatTime(existingSlot.startTime)} to ${formatTime(existingSlot.endTime)} at ${existingSlot.location}`
        };
      }
    }

    return { hasClash: false };
  } catch (error) {
    console.error('Error checking slot clash:', error);
    throw new Error('Failed to check for slot clashes');
  }
}

// Function to update a timetable slot
async function updateTimetableSlot(slotId, updateData) {
    try {
        // Get the original slot first to compare changes
        const originalSlot = await TimetableSlot.findById(slotId);
        if (!originalSlot) {
            throw new Error('Slot not found');
        }

        // Validate time range if both startTime and endTime are being updated
        const startTime = updateData.startTime || originalSlot.startTime;
        const endTime = updateData.endTime || originalSlot.endTime;
        
        const timeValidation = validateTimeRange(startTime, endTime);
        if (!timeValidation.valid) {
            throw new Error(timeValidation.error);
        }

        // Check for slot clashes if time or location is being changed
        const isTimeChanged = updateData.startTime || updateData.endTime;
        const isLocationChanged = updateData.location && updateData.location !== originalSlot.location;
        const isDateChanged = updateData.date && updateData.date.getTime() !== originalSlot.date.getTime();
        
        if (isTimeChanged || isLocationChanged || isDateChanged) {
            const date = updateData.date || originalSlot.date;
            const location = updateData.location || originalSlot.location;
            
            const clashValidation = await checkSlotClash(date, startTime, endTime, location, slotId);
            if (clashValidation.hasClash) {
                throw new Error(clashValidation.message);
            }
        }

        const updatedSlot = await TimetableSlot.findByIdAndUpdate(
            slotId,
            updateData,
            { new: true }
        );
        
        return updatedSlot;
    } catch (error) {
        console.error('Error updating timetable slot:', error);
        throw error;
    }
}

// Function to delete a timetable slot
async function deleteTimetableSlot(slotId) {
    try {
        const deletedSlot = await TimetableSlot.findByIdAndUpdate(
            slotId,
            { isActive: false },
            { new: true }
        );
        
        return deletedSlot;
    } catch (error) {
        console.error('Error deleting timetable slot:', error);
        throw error;
    }
}

// Function to add a single slot to a specific week
async function addSlotToWeek(timetableId, weekNumber, slotData) {
    try {
        // Get the timetable to find its start date
        const timetable = await Timetable.findById(timetableId);
        if (!timetable) {
            throw new Error('Timetable not found');
        }
        
        let slotDate;
        let dayOfWeek;
        
        // If date is provided directly from the form, use it
        if (slotData.date) {
            slotDate = new Date(slotData.date);
            // Get the day of week from the provided date
            const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
            dayOfWeek = dayNames[slotDate.getDay()];
        } else {
            // Calculate the date for the given week and day
            // Use a fixed academic year start date for consistency
            let startDate;
            if (timetable.startDate) {
                startDate = new Date(timetable.startDate);
            } else {
                // Default to current academic year - starting in September
                const currentYear = new Date().getFullYear();
                const currentMonth = new Date().getMonth(); // 0-based
                // If we're before September, use previous year's academic year
                const academicYear = currentMonth < 8 ? currentYear - 1 : currentYear;
                startDate = new Date(academicYear, 8, 1); // September 1st
            }
            
            // Ensure we start from a Monday
            const dayOfWeekStart = startDate.getDay();
            const daysToMonday = dayOfWeekStart === 0 ? 1 : (8 - dayOfWeekStart) % 7;
            if (daysToMonday > 0) {
                startDate.setDate(startDate.getDate() + daysToMonday);
            }
            
            // If dayOfWeek is provided in slotData, use it; otherwise default to Monday
            dayOfWeek = slotData.dayOfWeek || 'Monday';
            const dayNames = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
            const dayIndex = dayNames.indexOf(dayOfWeek);
            
            if (dayIndex === -1) {
                throw new Error(`Invalid day of week: ${dayOfWeek}`);
            }
            
            // Calculate the actual date for this slot
            // Week 1 starts at startDate (which is now a Monday)
            const daysFromStart = (weekNumber - 1) * 7 + dayIndex;
            slotDate = new Date(startDate);
            slotDate.setDate(startDate.getDate() + daysFromStart);
        }
        
        console.log(`Adding slot for Week ${weekNumber}, ${dayOfWeek}`);
        console.log(`Calculated slot date: ${slotDate.toDateString()}`);
        console.log(`Slot data:`, slotData);
        
        // Ensure all required fields are present
        if (!slotData.subject || !slotData.startTime || !slotData.endTime || !slotData.location) {
            throw new Error('Missing required fields: subject, startTime, endTime, and location are required');
        }
        
        // Validate time format
        const timePattern = /^([01]?[0-9]|2[0-3]):[0-5][0-9]$/;
        if (!timePattern.test(slotData.startTime) || !timePattern.test(slotData.endTime)) {
            throw new Error('Time must be in HH:MM format');
        }

        // Validate time range (9 AM to 8 PM)
        const timeValidation = validateTimeRange(slotData.startTime, slotData.endTime);
        if (!timeValidation.valid) {
            throw new Error(timeValidation.error);
        }

        // Check for slot clashes
        const clashValidation = await checkSlotClash(slotDate, slotData.startTime, slotData.endTime, slotData.location);
        if (clashValidation.hasClash) {
            throw new Error(clashValidation.message);
        }
        
        // Generate slotId with location for uniqueness
        const dateStr = slotDate.toISOString().split('T')[0].replace(/-/g, '');
        const timeStr = slotData.startTime.replace(':', '');
        const locationStr = slotData.location.replace(/[^a-zA-Z0-9]/g, ''); // Remove special characters
        const slotId = `${timetableId}_W${weekNumber}_${dateStr}_${timeStr}_${locationStr}`;
        
        const newSlot = new TimetableSlot({
            timetableId,
            weekNumber,
            slotId,
            dayOfWeek: dayOfWeek,
            date: slotDate,
            startTime: slotData.startTime,
            endTime: slotData.endTime,
            subject: slotData.subject,
            location: slotData.location,
            type: slotData.type || 'Lecture',
            teacherId: slotData.teacherId || null,
            classId: slotData.classId || null,
            isRecurring: slotData.isRecurring !== undefined ? slotData.isRecurring : true,
            isActive: true
        });
        
        console.log('About to save slot:', newSlot);
        
        await newSlot.save();
        
        console.log('Slot saved successfully with ID:', newSlot._id);
        
        return newSlot;
    } catch (error) {
        console.error('Error adding slot to week:', error);
        throw error;
    }
}

// Function to delete a timetable
async function deleteTimetable(timetableId) {
    try {
        const deletedTimetable = await Timetable.findByIdAndDelete(timetableId);
        return deletedTimetable;
    } catch (error) {
        console.error('Error deleting timetable:', error);
        throw error;
    }
}

// Function to delete all slots for a timetable
async function deleteTimetableSlotsByTimetableId(timetableId) {
    try {
        const result = await TimetableSlot.deleteMany({ timetableId });
        return result;
    } catch (error) {
        console.error('Error deleting timetable slots:', error);
        throw error;
    }
}

// Time validation helper function for timetable slots
function validateTimeRange(startTime, endTime) {
  // Parse time strings to get hours and minutes
  const parseTime = (timeString) => {
    const [hours, minutes] = timeString.split(':').map(Number);
    return { hours, minutes, totalMinutes: hours * 60 + minutes };
  };

  const start = parseTime(startTime);
  const end = parseTime(endTime);

  // Define allowed time range: 9:00 AM (09:00) to 8:00 PM (20:00)
  const earliestTime = 9 * 60; // 9:00 AM in minutes
  const latestTime = 20 * 60;  // 8:00 PM in minutes

  // Validate start time is within allowed range
  if (start.totalMinutes < earliestTime || start.totalMinutes >= latestTime) {
    return {
      valid: false,
      error: 'Start time must be between 9:00 AM and 8:00 PM'
    };
  }

  // Validate end time is within allowed range
  if (end.totalMinutes < earliestTime || end.totalMinutes > latestTime) {
    return {
      valid: false,
      error: 'End time must be between 9:00 AM and 8:00 PM'
    };
  }

  // Validate that end time is after start time
  if (end.totalMinutes <= start.totalMinutes) {
    return {
      valid: false,
      error: 'End time must be after start time'
    };
  }

  return { valid: true };
}



module.exports = { 
    dynamicSort, forClassDeatils, forTeacherClasses, creatXl, createXlAttSheet, createNewXlAttSheet,
    studentAttendance, forUserClasses, allLecTeacher, removeStudent, forJoinClass, 
    getOwner, compare, downloadXL, updatestudent, removeAllStudent, isStudentOnLeave, 
    updateAttendanceForApprovedLeave, markStudentsOnLeave, updateExistingAttendanceForLeave, 
    updateAttendanceForClass, addStudentsOnLeaveToNewRecord, getTimetableByWeek, 
    getTimetableByDate, createTimetableEntry, updateTimetableEntry, deleteTimetableEntry, 
    getAvailableTimeSlots, getTimetableStats,
    createTimetableForProgramme, getAllProgrammes, getSemestersByProgramme, 
    getAllTimetables, createRecurringSlots, getTimetableSlots, getTimetableSlotById, getTimetableSlotBySlotId, getTimetableById, updateTimetableSlot, 
    deleteTimetableSlot, addSlotToWeek, deleteTimetable, deleteTimetableSlotsByTimetableId, checkSlotClash
}