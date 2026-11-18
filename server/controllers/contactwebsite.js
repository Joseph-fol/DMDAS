const Mail = require("../models/contact.model");
const { sendContactEmail } = require("../services/contactEmail.service");


const gmailService = async (req, res) =>{
    const { fullName, universityName, officialGmail, phoneNumber, subject, message} = req.body

    if (!fullName || !universityName || !officialGmail || !phoneNumber || !subject || !message){
        return res.status(400).json({
            message: "All input field is required, fill in all the details"
        })
    }

    try{
        const userInformation = new Mail({
            fullName, 
            universityName, 
            officialGmail, 
            phoneNumber, 
            subject, 
            message
        })

        await userInformation.save();

        const emailResult = await sendContactEmail({
            fullName,
            universityName,
            officialGmail,
            phoneNumber,
            subject,
            message,
        });

        if (!emailResult || emailResult.error || emailResult.success === false) {
            const emailError = emailResult?.error?.message
                || emailResult?.error
                || "Resend could not deliver the feedback email";
            console.error("Failed to send contact feedback email:", emailError);
            return res.status(502).json({
                message: "Feedback saved, but the email could not be sent.",
                error: String(emailError),
            });
        }

        return res.status(201).json({
            message: "Message received",
            details: `Thank you for reaching out, ${fullName}. Our support team will get back to you via ${officialGmail} shortly`
        })
        
    } catch(error){
        return res.status(500).json({
            message: "Failed to receive user details",
            error: error.message
        })
    }
}

module.exports = { gmailService }